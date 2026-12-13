import {
  date,
  entity,
  int,
  role,
  text,
  uuid,
} from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class Assessment {
  @uuid() id!: string;

  @text({ max: 200 }) userName!: string;

  @int() overallScore!: number;

  @text({ max: 50 }) overallStatus!: string;

  @date() completedAt!: Date;

  @int() criticalCount!: number;

  @int() warningCount!: number;

  @int() healthyCount!: number;

  // What was assessed. Optional so assessments saved before these existed still load.
  // Lengths match SCOPE_LIMITS in @rayfin-app/shared.
  @text({ max: 200, optional: true }) organization?: string;

  @text({ max: 200, optional: true }) tenant?: string;

  @text({ max: 1000, optional: true }) workspaces?: string;

  @text({ max: 200, optional: true }) capacity?: string;

  @text({ max: 50, optional: true }) environment?: string;

  // Set when answers were pre-filled from an imported FAR review.
  @text({ max: 20, optional: true }) source?: string;

  @text({ max: 40, optional: true }) farReviewedAt?: string;

  @text({ max: 200 }) owner_id!: string;
}