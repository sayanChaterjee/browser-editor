import mongoose, { Schema } from 'mongoose';

// A user in a contest: joined the room (before or during it), the project they work in, and
// when they submitted. One per user and contest.
export interface IParticipant {
  contestId: string;
  userId: string;
  // From the signed user token when they joined, so the entry list needs no other service
  name?: string | null;
  email?: string | null;
  joinedAt: Date;
  projectId: string | null;
  // When they started working (the project was linked); time taken is measured from here
  startedAt?: Date | null;
  submittedAt: Date | null;
  // Banned (user.banned.v1): an entry submitted for them later is disqualified too
  disqualified?: boolean;
}

const ParticipantSchema = new Schema<IParticipant>(
  {
    contestId: { type: String, required: true },
    userId: { type: String, required: true },
    name: { type: String, default: null },
    email: { type: String, default: null },
    joinedAt: { type: Date, required: true },
    projectId: { type: String, default: null },
    startedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    disqualified: { type: Boolean, default: false },
  },
  { versionKey: false },
);

ParticipantSchema.index({ contestId: 1, userId: 1 }, { unique: true });
ParticipantSchema.index({ userId: 1 });

export default mongoose.model<IParticipant>('Participant', ParticipantSchema);
