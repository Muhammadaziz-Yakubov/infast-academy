import mongoose, { Schema, Document, Model } from 'mongoose';

export interface ICeoTask extends Document {
  title: string; description: string; priority: 'LOW' | 'MEDIUM' | 'HIGH'; status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  startAt?: Date; deadline?: Date; completedAt?: Date; subtasks: { title: string; done: boolean }[]; fineGenerated: boolean;
  createdBy: string; createdAt: Date; updatedAt: Date;
}
const CeoTaskSchema = new Schema<ICeoTask>({
  title: { type: String, required: true, trim: true, maxlength: 200 }, description: { type: String, default: '', maxlength: 5000 },
  priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' }, status: { type: String, enum: ['TODO', 'IN_PROGRESS', 'DONE'], default: 'TODO', index: true },
  startAt: Date, deadline: { type: Date, index: true }, completedAt: Date,
  subtasks: [{ title: { type: String, required: true, maxlength: 300 }, done: { type: Boolean, default: false } }],
  fineGenerated: { type: Boolean, default: false, index: true }, createdBy: { type: String, required: true },
}, { timestamps: true });
CeoTaskSchema.index({ status: 1, deadline: 1 });
export const CeoTask: Model<ICeoTask> = mongoose.models.CeoTask || mongoose.model<ICeoTask>('CeoTask', CeoTaskSchema);
