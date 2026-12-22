# Spokemint Database Schema (PostgreSQL)

All primary keys use `UUID` (`uuid.uuid4`) to prevent sequential ID enumeration. Sensitive identifiers (IP addresses, device fingerprints, restore keys) are stored as salted SHA-256 HMAC hashes rather than plaintext wherever lookup-only semantics apply.

## 1. Core Identity & Consent Models (`apps/accounts`)

- **`accounts_user`**: Custom user model (`id` UUID PK, `email` unique, `password`, `display_handle`, `is_verified`, `google_sub` nullable unique, `is_active`, `is_staff`, `is_superuser`, `deleted_at` nullable, `created_at`, `updated_at`).
- **`accounts_anonymoussession`**: Temporary anonymous sessions (`id` UUID PK, `public_id` unique string without exposing DB UUID directly, `token_hash` unique, `ip_hash`, `device_hash`, `country_code`, `language_code`, `is_active`, `last_seen_at`, `expires_at`, `revoked_at`).
- **`accounts_userprofile`**: (`id` UUID PK, `user` OneToOne nullable, `anonymous_session` OneToOne nullable, `display_name`, `declared_gender` [`unspecified`|`male`|`female`|`non_binary`], `country` FK `core_country`, `language` FK `core_language`, `interests` JSONField, `avatar_color`, `show_premium_badge`).
- **`accounts_userpreferences`**: (`id` UUID PK, `user` / `anonymous_session`, `preferred_mode` [`text`|`voice`|`video`], `preferred_gender` [`anyone`|`female`|`male`], `preferred_country_code`, `preferred_region`, `preferred_language_code`, `safe_video_blur`, `auto_translate`, `sound_effects`).
- **`accounts_userconsent`**: (`id` UUID PK, `user` / `anonymous_session`, `birth_year`, `age_attested`, `eligibility_token_id`, `terms_version`, `privacy_version`, `dpdp_consent`, `ip_hash`, `consented_at`).

## 2. Reference, Settings & CMS Models (`apps/analytics` & `apps/core`)

- **`core_country`**: (`code` PK char(2), `name`, `region` [`asia`|`europe`|`north_america`|`south_america`|`africa`|`oceania`|`middle_east`], `is_active`).
- **`core_language`**: (`code` PK char(5), `name`, `native_name`, `is_rtl` bool, `is_active`).
- **`core_platformsetting`**: (`key` PK, `value_json`, `description`, `updated_by`, `updated_at`).
- **`core_faqitem`**: (`id` UUID PK, `language_code`, `question`, `answer`, `sort_order`, `is_published`).
- **`core_sitecontent`**: (`id` UUID PK, `slug`, `language_code`, `title`, `body_markdown`, `seo_description`, `updated_at`).

## 3. Matchmaking & Chat Models (`apps/matchmaking`, `apps/chat`)

- **`matchmaking_matchqueue`**: (`id` UUID PK, `actor_key` indexed, `user`, `anonymous_session`, `mode`, `preferences_json`, `is_premium`, `status` [`queued`|`matched`|`cancelled`|`expired`], `enqueued_at`, `expires_at`, `matched_at`).
- **`chat_chatsession`**: (`id` UUID PK, `mode` [`text`|`voice`|`video`], `status` [`active`|`ended`], `rtc_provider` [`webrtc_p2p`|`livekit`], `rtc_room_id`, `started_at`, `ended_at`, `end_reason` [`user_leave`|`next_skip`|`disconnect`|`moderation`|`error`], `duration_seconds`).
- **`chat_chatparticipant`**: (`id` UUID PK, `session` FK, `actor_key` indexed, `user`, `anonymous_session`, `role` [`caller`|`callee`], `joined_at`, `left_at`, `skipped` bool). Unique constraint on `(session, actor_key)`.
- **`chat_message`**: *(Created only when `PERSIST_MESSAGES=True`; ephemeral by default)* (`id` UUID PK, `session` FK, `sender_key`, `body`, `created_at`, `expires_at`).

## 4. Safety, Moderation & RBAC Models (`apps/moderation`)

- **`moderation_blockeduser`**: (`id` UUID PK, `blocker_key` indexed, `blocked_key` indexed, `blocker_user`, `blocked_user`, `reason`, `created_at`). Unique constraint `(blocker_key, blocked_key)`.
- **`moderation_userreport`**: (`id` UUID PK, `session` FK nullable, `reporter_key`, `reported_key`, `category` [`nudity`|`harassment`|`hate_speech`|`threats`|`suspected_minor`|`spam`|`scams`|`inappropriate`|`other`], `explanation`, `metadata_json`, `risk_score`, `status`, `created_at`).
- **`moderation_moderationcase`**: (`id` UUID PK, `report` OneToOne, `target_key`, `target_user`, `target_anonymous_session`, `priority` [`low`|`medium`|`high`|`critical`], `status` [`open`|`in_review`|`action_taken`|`dismissed`|`appealed`], `assigned_moderator`, `ai_signals_json`, `requires_human_review`, `reviewer_notes`, `resolved_at`).
- **`moderation_userban`**: (`id` UUID PK, `target_key`, `user`, `anonymous_session`, `ip_hash`, `ban_type` [`temporary`|`permanent`], `reason`, `case` FK, `issued_by`, `starts_at`, `expires_at`, `is_active`, `appeal_status` [`none`|`pending`|`approved`|`rejected`], `appeal_text`, `appeal_reviewed_by`, `appeal_reviewed_at`).
- **`moderation_adminrole`**: (`id` UUID PK, `user` OneToOne, `role` [`super_admin`|`moderator`|`support_agent`|`finance_admin`], `is_active`, `assigned_by`, `created_at`).
- **`moderation_auditlog`**: (`id` UUID PK, `actor_user`, `actor_role`, `action`, `target_type`, `target_id`, `ip_hash`, `metadata_json`, `created_at`).

## 5. Subscriptions, Payments & Notifications (`apps/subscriptions`, `apps/payments`, `apps/notifications`)

- **`subscriptions_subscription`**: (`id` UUID PK, `user`, `anonymous_session`, `plan_code` [`free`|`weekly`|`monthly`|`yearly`], `status` [`pending`|`active`|`expired`|`cancelled`|`refunded`], `starts_at`, `expires_at`, `auto_renew`, `restore_hash` unique).
- **`subscriptions_premiumentitlement`**: (`id` UUID PK, `subscription` OneToOne, `user`, `anonymous_session`, `can_filter_gender`, `can_filter_country`, `can_filter_region`, `has_priority_matching`, `is_ad_free`, `has_premium_badge`, `valid_until`).
- **`payments_payment`**: (`id` UUID PK, `user`, `anonymous_session`, `subscription` FK, `provider` [`razorpay`], `order_id` unique, `payment_id` nullable unique, `amount_paise`, `currency`, `status`, `signature_verified`, `webhook_verified`, `refund_id`, `refund_status`, `raw_event_json`, `created_at`).
- **`notifications_notification`**: (`id` UUID PK, `user`, `fcm_token`, `title`, `body`, `category`, `is_read`, `data_json`, `created_at`).
