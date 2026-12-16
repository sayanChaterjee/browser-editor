import mongoose, { Schema, Document } from 'mongoose';

export const DEFAULT_MAX_STRIKES = 4;

/** One line of the rubric judges mark entries by. */
export interface ICriterion {
    title: string;
    maxPoints: number;
}

export interface IJudge {
    userId: string;
    name: string;
}

export interface IContest extends Document {
    title: string;
    // Plain text written by the admin; visible before the start
    rules?: string;
    startTime: Date;
    endTime: Date;
    imageUrl?: string;
    html?: string;
    css?: string;
    js?: string;
    status: 'pending' | 'active' | 'ended';
    // The strike that ends the contest for a participant; fixed once it has started
    maxStrikes: number;
    // Whether entries may load files from other sites (CDN libraries, web fonts, images)
    allowExternalFiles: boolean;
    // Grading (domain/grading)
    rubric: ICriterion[];
    judges: IJudge[];
    // Marks an entry needs from different judges before it counts as graded
    judgesPerEntry: number;
    // Saves so far: above 0 the rubric is locked
    scoresSaved: number;
    // Set while participants can see the results
    resultsPublishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

const ContestSchema: Schema = new Schema({
    title: { type: String, required: true },
    rules: { type: String, default: '' },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    imageUrl: { type: String, required: false },
    html: { type: String, required: false },
    css: { type: String, required: false },
    js: { type: String, required: false },
    status: { type: String, enum: ['pending', 'active', 'ended'], default: 'pending' },
    maxStrikes: { type: Number, default: DEFAULT_MAX_STRIKES },
    allowExternalFiles: { type: Boolean, default: false },
    rubric: { type: [{ _id: false, title: { type: String, required: true }, maxPoints: { type: Number, required: true } }], default: [] },
    judges: { type: [{ _id: false, userId: { type: String, required: true }, name: { type: String, required: true } }], default: [] },
    judgesPerEntry: { type: Number, default: 1 },
    scoresSaved: { type: Number, default: 0 },
    resultsPublishedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model<IContest>('Contest', ContestSchema);
