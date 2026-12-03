import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import {
  accounts,
  memberRoles,
  members,
  organizations,
  roles,
  sessions,
  subscriptions,
  users,
  verifications,
  type Database,
} from "@wco/db";
import {
  PRESET_ROLE_KEYS,
  PRESET_ROLE_PERMISSIONS,
  type PresetRoleKey,
} from "@wco/shared";
import { hashPassword, verifyPassword } from "../../lib/password";

export interface AuthModuleConfig {
  readonly db: Database;
  readonly secret: string;
  readonly baseUrl: string;
  readonly trustedOrigins?: ReadonlyArray<string>;
  readonly googleClientId?: string;
  readonly googleClientSecret?: string;
}

const ROLE_DISPLAY_NAMES: Record<PresetRoleKey, string> = {
  manager: "Manager",
  administrator: "Administrator",
  receiver: "Receiver",
  picker: "Picker",
  packer: "Packer",
  labeler: "Labeler",
};

function deriveOrganizationSlug(
  userId: string,
  usernameValue: string | null,
  nameValue: string,
): string {
  const sourceLabel = (usernameValue ?? nameValue ?? "workspace").trim();
  const baseSlug =
    sourceLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "workspace";
  const normalizedUserSuffix =
    userId
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 12) || crypto.randomUUID().replace(/-/g, "").slice(0, 12);

  return `${baseSlug}-${normalizedUserSuffix}`;
}

/**
 * Provisions an organization, free subscription, all six preset roles,
 * an active member row, and the `manager` role assignment for a newly registered
 * owner user when they do not already belong to any organization.
 */
async function provisionOwnerOrganizationIfMissing(
  db: Database,
  user: {
    readonly id: string;
    readonly name: string;
    readonly username: string | null;
  },
): Promise<void> {
  const existingMembership = await db
    .select({ id: members.id })
    .from(members)
    .where(eq(members.userId, user.id))
    .limit(1);

  if (existingMembership.length > 0) {
    return;
  }

  await db.transaction(async (transaction) => {
    const insideTransactionMembership = await transaction
      .select({ id: members.id })
      .from(members)
      .where(eq(members.userId, user.id))
      .limit(1);

    if (insideTransactionMembership.length > 0) {
      return;
    }

    const slug = deriveOrganizationSlug(user.id, user.username, user.name);
    const displayName = user.name.trim() || user.username || "Workspace";
    const organizationName = `${displayName} Organization`;

    const [organization] = await transaction
      .insert(organizations)
      .values({
        name: organizationName,
        slug,
        isDemo: false,
      })
      .returning();

    if (!organization) {
      throw new Error("Failed to provision organization for new user");
    }

    await transaction.insert(subscriptions).values({
      organizationId: organization.id,
      plan: "free",
      status: "active",
      provider: "paddle",
    });

    const createdRoles = await transaction
      .insert(roles)
      .values(
        PRESET_ROLE_KEYS.map((roleKey) => ({
          organizationId: organization.id,
          key: roleKey,
          name: ROLE_DISPLAY_NAMES[roleKey],
          isPreset: true,
          permissions: [...PRESET_ROLE_PERMISSIONS[roleKey]],
        })),
      )
      .returning({ id: roles.id, key: roles.key });

    const managerRoleId = createdRoles.find(
      (role) => role.key === "manager",
    )?.id;

    if (!managerRoleId) {
      throw new Error("Failed to provision preset manager role");
    }

    const [createdMember] = await transaction
      .insert(members)
      .values({
        organizationId: organization.id,
        userId: user.id,
        name: user.name,
        hireDate: new Date().toISOString().slice(0, 10),
        status: "active",
        mustChangePassword: false,
        isDemoAccount: false,
      })
      .returning({ id: members.id });

    if (!createdMember) {
      throw new Error("Failed to provision owner member record");
    }

    await transaction.insert(memberRoles).values({
      organizationId: organization.id,
      memberId: createdMember.id,
      roleId: managerRoleId,
    });
  });
}

/**
 * Supports username + password owner sign-up (on both `/sign-up/username` and
 * `/sign-up/email`) without sending or requiring an external email address by
 * synthesizing a deterministic local placeholder email (`<username>@local.wco.invalid`)
 * whenever `email` is omitted.
 */
function ownerUsernameSignUpPlugin(): BetterAuthPlugin {
  return {
    id: "owner-username-sign-up",
    onRequest: async (request) => {
      if (request.method !== "POST") {
        return;
      }

      const url = new URL(request.url);
      const trimmedPathname = url.pathname.replace(/\/+$/, "");
      const isUsernameSignUp = trimmedPathname.endsWith("/sign-up/username");
      const isEmailSignUp = trimmedPathname.endsWith("/sign-up/email");
      if (!isUsernameSignUp && !isEmailSignUp) {
        return;
      }

      const contentType = request.headers.get("content-type") ?? "";
      if (!contentType.toLowerCase().includes("application/json")) {
        return;
      }

      let parsedBody: unknown;
      try {
        parsedBody = await request.clone().json();
      } catch {
        return;
      }

      if (
        !parsedBody ||
        typeof parsedBody !== "object" ||
        Array.isArray(parsedBody)
      ) {
        return;
      }

      const payload: Record<string, unknown> = {
        ...(parsedBody as Record<string, unknown>),
      };

      const rawUsername =
        typeof payload.username === "string" ? payload.username.trim() : "";

      if (rawUsername.length > 0) {
        payload.username = rawUsername;
        if (
          typeof payload.email !== "string" ||
          payload.email.trim().length === 0
        ) {
          payload.email = `${rawUsername.toLowerCase()}@local.wco.invalid`;
        }
        if (
          typeof payload.name !== "string" ||
          payload.name.trim().length === 0
        ) {
          payload.name = rawUsername;
        }
      }

      if (isUsernameSignUp) {
        url.pathname = `${trimmedPathname.slice(0, -"/sign-up/username".length)}/sign-up/email`;
      }

      const headers = new Headers(request.headers);
      headers.delete("content-length");

      return {
        request: new Request(url.toString(), {
          method: request.method,
          headers,
          body: JSON.stringify(payload),
        }),
      };
    },
  };
}

/**
 * Configures Better Auth with Drizzle PostgreSQL adapter (`usePlural: true`),
 * username + password authentication using Workers-safe WebCrypto PBKDF2-SHA256,
 * optional Google OAuth, zero outbound email sending, and automatic owner workspace provisioning.
 */
export function createAuth(config: AuthModuleConfig) {
  const baseOrigin = new URL(config.baseUrl).origin;
  const trustedOrigins = Array.from(
    new Set([baseOrigin, ...(config.trustedOrigins ?? [])]),
  );

  const hasGoogleOAuth =
    Boolean(config.googleClientId) && Boolean(config.googleClientSecret);

  return betterAuth({
    appName: "Warehouse Core Operations",
    baseURL: config.baseUrl,
    basePath: "/api/v1/auth",
    secret: config.secret,
    trustedOrigins,
    database: drizzleAdapter(config.db, {
      provider: "pg",
      usePlural: true,
      schema: {
        users,
        sessions,
        accounts,
        verifications,
      },
    }),
    user: {
      additionalFields: {
        preferredLocale: {
          type: "string",
          required: false,
          defaultValue: "uk",
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      autoSignIn: true,
      password: {
        hash: hashPassword,
        verify: ({ hash, password }) => verifyPassword(password, hash),
      },
    },
    socialProviders: hasGoogleOAuth
      ? {
          google: {
            clientId: config.googleClientId!,
            clientSecret: config.googleClientSecret!,
          },
        }
      : undefined,
    advanced: {
      useSecureCookies: config.baseUrl.startsWith("https://"),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (createdUser) => {
            try {
              await provisionOwnerOrganizationIfMissing(config.db, {
                id: createdUser.id,
                name: createdUser.name,
                username:
                  typeof createdUser.username === "string"
                    ? createdUser.username
                    : null,
              });
            } catch (error) {
              // Remove the unprovisioned auth user when workspace creation fails
              // so retrying sign-up with the same identity succeeds cleanly.
              const [existingMembership] = await config.db
                .select({ id: members.id })
                .from(members)
                .where(eq(members.userId, createdUser.id))
                .limit(1);

              if (!existingMembership) {
                await config.db
                  .delete(users)
                  .where(eq(users.id, createdUser.id));
              }

              throw error;
            }
          },
        },
      },
    },
    plugins: [username(), ownerUsernameSignUpPlugin()],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
