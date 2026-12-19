import mongoose, { Schema } from 'mongoose';

/** One judge's marks for one entry. Saving again replaces them. */
export interface IScore {
  contestId: string;
  submissionId: string;
  judgeId: string;
  judgeName: string;
  // In the order of the contest's rubric, which can't change once there are scores
  points: number[];
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}

const ScoreSchema = new Schema<IScore>(
  {
    contestId: { type: String, required: true },
    submissionId: { type: String, required: true },
    judgeId: { type: String, required: true },
    judgeName: { type: String, required: true },
    points: { type: [Number], required: true },
    comment: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);

ScoreSchema.index({ submissionId: 1, judgeId: 1 }, { unique: true });
ScoreSchema.index({ contestId: 1 });

export default mongoose.model<IScore>('Score', ScoreSchema);
