"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError } from "../lib/api";
import { clearMismatchingProjects, deleteLocalProject } from "../lib/indexedDB";
import { isNewAccount, latestCode, listProjects, localProjectToOpen, projectToOpen, STARTER } from "../lib/practiceProject";
import { saveProject, type Code, type Project } from "../lib/projectsApi";
import { rememberUser, rememberedUser } from "../lib/session";
import { SERVERS_READY_EVENT } from "../lib/serverStatus";
import { fetchProfile, type Profile } from "../lib/userApi";
import { useAutosave } from "./useAutosave";

// Loading the projects failed: tried again after this long
const RELOAD_RETRY_MS = 10_000;

interface UseProjectManagerProps {
    onLogout: () => void;
    showToast?: (message: string, type: "success" | "error" | "warning" | "info") => void;
    onUserLoaded?: (id: string) => void;
}

/** The practice workspace's projects: loading, switching, creating, auto-sync and saving. */
export function useProjectManager({
    onLogout,
    showToast,
    onUserLoaded,
}: UseProjectManagerProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const requestedProjectId = searchParams.get("projectId");

    const [html, setHtml] = useState("");
    const [css, setCss] = useState("");
    const [js, setJs] = useState("");
    const [projectName, setProjectName] = useState("");
    const [projectId, setProjectId] = useState<string | null>(null);
    const [projects, setProjects] = useState<Project[]>([]);
    const [userProfile, setUserProfile] = useState<Profile | null>(null);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [isCreatingProject, setIsCreatingProject] = useState(false);
    const [isModalCancelable, setIsModalCancelable] = useState(true);
    const [isLoading, setIsLoading] = useState(true);
    const [loadingMessage, setLoadingMessage] = useState("Loading your workspace...");
    // The projects couldn't be loaded and nothing is open: practice waits (and retries) rather
    // than showing an empty editor whose typing would be saved nowhere
    const [loadFailed, setLoadFailed] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const retryLoad = () => {
        setLoadFailed(false);
        setIsLoading(true);
        setLoadingMessage("Loading your workspace...");
        setLoadAttempt((attempt) => attempt + 1);
    };

    const { autosaveFailed, markSynced } = useAutosave({ projectId, html, css, js, isLoading });

    const notify = (message: string, type: "success" | "error" | "warning" | "info" = "info") => {
        if (showToast) {
            showToast(message, type);
        }
    };

    // The loader runs when the requested project changes, using the caller's latest
    // callbacks (they are new functions on every render)
    const callbacks = useRef({ onLogout, onUserLoaded });
    useEffect(() => {
        callbacks.current = { onLogout, onUserLoaded };
    });

    // Opened from this browser's local copy before the server answered (see initData)
    const preloaded = useRef<(Code & { id: string }) | null>(null);
    const codeRef = useRef({ html, css, js });
    useEffect(() => {
        codeRef.current = { html, css, js };
    });

    useEffect(() => {
        const showCode = (code: Code) => {
            setHtml(code.html);
            setCss(code.css);
            setJs(code.js);
            markSynced(code);
        };

        /**
         * Shows a project's code, unless it is the project opened from the local copy and the
         * user has edited it since: those edits are newer than anything the server has.
         */
        const applyCode = (id: string, code: Code) => {
            const opened = preloaded.current;
            const current = codeRef.current;
            const edited = opened?.id === id
                && (current.html !== opened.html || current.css !== opened.css || current.js !== opened.js);
            if (!edited) showCode(code);
        };

        /** Opens this browser's copy of the last project, if the user who last worked here has one. */
        const openLocalCopy = async (lastUser: string) => {
            const pick = await localProjectToOpen(lastUser, requestedProjectId);
            if (!pick) return;
            setProjectId(pick.id);
            setProjectName(pick.name);
            applyCode(pick.id, pick);
            // After applying: edits are measured from what was opened
            preloaded.current = { id: pick.id, html: pick.html, css: pick.css, js: pick.js };
            callbacks.current.onUserLoaded?.(lastUser);
            setIsLoading(false);
        };

        /** Null when it can't be told who is signed in; throws a 401 when nobody is. */
        const loadProfile = async (): Promise<Profile | null> => {
            let profile: Profile | null = null;
            try {
                profile = await fetchProfile();
                setUserProfile(profile);
                const uid = profile.id || profile.email;
                if (uid) {
                    rememberUser(uid);
                    await clearMismatchingProjects(uid);
                    callbacks.current.onUserLoaded?.(uid);
                }
            } catch (err) {
                if (err instanceof ApiError && err.status === 401) throw err;
                console.error("Profile fetch failed", err);
            }
            return profile;
        };

        const openFromServer = async (profile: Profile | null, lastUser: string | null) => {
            // Someone who already worked in this browser has had the starter project (perhaps since
            // deleted): nothing to wait for. Sign-in pages forget the user, so a new account waits
            const seenHere = !!lastUser && (lastUser === profile?.id || lastUser === profile?.email);
            const data = await listProjects(
                !seenHere && isNewAccount(profile?.createdAt),
                () => setLoadingMessage("Setting up your workspace..."),
            );
            listed = true;

            // The project opened from this browser's copy was deleted (the projects page,
            // another device): close it and forget the copy, or saving would recreate it
            const opened = preloaded.current;
            if (opened && !data.some((p) => p._id === opened.id)) {
                preloaded.current = null;
                setProjectId(null);
                setProjectName("");
                showCode({ html: "", css: "", js: "" });
                await deleteLocalProject(opened.id).catch(() => {});
            }
            if (data.length === 0) {
                setIsModalCancelable(false);
                setShowCreateModal(true);
                return;
            }
            setProjects(data);
            const project = await projectToOpen(data, requestedProjectId, preloaded.current?.id);
            setProjectId(project._id);
            setProjectName(project.name);
            applyCode(project._id, await latestCode(project, profile?.id || profile?.email || ""));
        };

        // Set once the project list arrives; anything else leaves nothing to open
        let listed = false;
        const initData = async () => {
            // Open straight away from this browser's copy: on a cold start the server can take
            // ~20 s, and the user can work meanwhile. The server's answer below then takes over
            // (keeping any edits made in between).
            const lastUser = rememberedUser();
            // No local copy to open: wait for the server
            if (lastUser) await openLocalCopy(lastUser).catch(() => {});

            let profile: Profile | null;
            try {
                profile = await loadProfile();
            } catch {
                callbacks.current.onLogout();
                return;
            }
            try {
                await openFromServer(profile, lastUser);
            } catch (error) {
                console.error("Failed to fetch projects", error);
            } finally {
                // Opened from this browser's copy, practice goes on and saves once the server answers
                if (!listed && !preloaded.current) setLoadFailed(true);
                setIsLoading(false);
            }
        };

        initData();
    }, [router, requestedProjectId, loadAttempt, markSynced]);

    // Couldn't load: try again by itself every so often, as well as on the button, and at once
    // when the servers are back (lib/serverStatus)
    useEffect(() => {
        if (!loadFailed) return;
        const timer = setTimeout(retryLoad, RELOAD_RETRY_MS);
        window.addEventListener(SERVERS_READY_EVENT, retryLoad);
        return () => {
            clearTimeout(timer);
            window.removeEventListener(SERVERS_READY_EVENT, retryLoad);
        };
    }, [loadFailed]);

    const handleCreateProject = async (name: string) => {
        // Check for duplicate project name
        const isDuplicate = projects.some(
            (p) => p.name.toLowerCase() === name.toLowerCase()
        );
        if (isDuplicate) {
            notify(`A project named "${name}" already exists. Please choose a different name.`, "error");
            return;
        }

        setIsCreatingProject(true);

        try {
            const created = await saveProject({ name, ...STARTER });
            if (created._id) {
                setProjectName(name);
                setHtml(STARTER.html);
                setCss(STARTER.css);
                setJs(STARTER.js);
                setProjectId(created._id);
                setProjects((prev) => [...prev, created]);
                notify(`Project "${name}" created successfully!`, "success");
            } else {
                notify("Project created but missing ID. Please try again.", "warning");
            }
        } catch (err) {
            notify(err instanceof ApiError ? `Failed to create project: ${err.message}` : "Network error while creating project.", "error");
        } finally {
            setIsCreatingProject(false);
            setShowCreateModal(false);
        }
    };

    // Exactly the code the caller passed, not this render's copy
    const saveCode = async ({ html, css, js }: Code) => {
        try {
            const saved = await saveProject({ name: projectName, html, css, js });
            if (saved._id) setProjectId(saved._id);
            markSynced({ html, css, js });
            notify("Code saved successfully!", "success");
        } catch (error) {
            console.error("Failed to save code", error);
            notify("Failed to save code. Please check your connection.", "error");
        }
    };

    return {
        html,
        setHtml,
        css,
        setCss,
        js,
        setJs,
        projectName,
        projectId,
        projects,
        userProfile,
        showCreateModal,
        setShowCreateModal,
        isCreatingProject,
        isModalCancelable,
        setIsModalCancelable,
        handleCreateProject,
        saveCode,
        autosaveFailed,
        isLoading,
        loadingMessage,
        loadFailed,
        retryLoad,
    };
}
