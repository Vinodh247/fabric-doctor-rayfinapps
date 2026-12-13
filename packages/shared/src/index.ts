/**
 * Browser-safe contracts for Fabric Doctor.
 *
 * These interfaces must stay aligned with the decorated
 * runtime entities in @rayfin-app/data.
 */

export interface AssessmentRecord {
  id: string;
  userName: string;
  overallScore: number;
  overallStatus: string;
  completedAt: Date;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
  /** Scope fields are null on assessments saved before scope was recorded. */
  organization?: string | null;
  tenant?: string | null;
  workspaces?: string | null;
  capacity?: string | null;
  environment?: string | null;
  /** 'far' when answers were pre-filled from an imported FAR review. */
  source?: string | null;
  /** When the imported FAR review ran (ISO 8601). */
  farReviewedAt?: string | null;
  owner_id: string;
}

export interface CategoryResultRecord {
  id: string;
  assessmentId: string;
  category: string;
  score: number;
  maximumScore: number;
  status: string;
  owner_id: string;
}

export interface FindingRecord {
  id: string;
  assessmentId: string;
  questionId: string;
  answerScore: number;
  category: string;
  severity: string;
  title: string;
  description: string;
  recommendation: string;
  evidenceKind?: string | null;
  evidenceNote?: string | null;
  owner_id: string;
}

export type UniversalAppSchema = {
  Assessment: AssessmentRecord;
  CategoryResult: CategoryResultRecord;
  Finding: FindingRecord;
};
export * from './assessment/index.js';
