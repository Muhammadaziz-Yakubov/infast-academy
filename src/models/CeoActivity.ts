import mongoose, { Schema, Document, Model } from 'mongoose';
export interface ICeoActivity extends Document { action: string; entity: string; entityId?: string; details?: string; actorId: string; createdAt: Date; }
const CeoActivitySchema = new Schema<ICeoActivity>({ action: { type: String, required: true }, entity: { type: String, required: true }, entityId: String, details: String, actorId: { type: String, required: true } }, { timestamps: { createdAt: true, updatedAt: false } });
CeoActivitySchema.index({ createdAt: -1 });
export const CeoActivity: Model<ICeoActivity> = mongoose.models.CeoActivity || mongoose.model<ICeoActivity>('CeoActivity', CeoActivitySchema);
