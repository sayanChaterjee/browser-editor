"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

/** A div that says whether it's on screen, so what moves in it can pause while it isn't (globals.css). */
export default function WhileVisible(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return <div {...props} ref={ref} data-onscreen={visible} />;
}
