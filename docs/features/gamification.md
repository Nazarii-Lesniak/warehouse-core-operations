# Post-MVP Feature: Fair, Opt-In Gamification

## Intent

Reward consistency and accuracy without reintroducing toxic public rankings or surveillance (preserving the core anti-goal against workers comparing peer error rates or speed).

## Additive Architecture Fit

- **Event Subscription (Zero Core Edits):** A dedicated `gamification` module subscribes to existing `DomainEvent` outbox events (`task.completed`, `shift.ended`, `count.approved`) without modifying receiving, picking, packing, or transfer flows.
- **Additive Tables (`packages/db`):**
  - `gamification_profiles` (`member_id`, `opted_in`, `current_streak_days`, `personal_best_units`, `updated_at`)
  - `gamification_badges` (`id`, `member_id`, `badge_code`, `awarded_at`)
- **Privacy & RBAC:** Workers view only their own badges and personal milestone progress via a gated `analytics.personal.gamification` permission; no cross-worker leaderboard endpoint is exposed.
- **Entitlement Gate:** Controlled via the central entitlement registry in `packages/shared` (e.g., Pro plan workspace toggle).
