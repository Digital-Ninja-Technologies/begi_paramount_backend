# How access control works in this project

This guide explains how the project decides whether a signed-in person may run a GraphQL operation. It is written for someone who wants to reuse the same design elsewhere.

## The idea in one minute

The project stores small permission records such as `GET:School` or `UPDATE:User`. A role is a named bundle of those permissions. A user can be linked to one or more roles. When a protected GraphQL operation runs, the guard checks the operation's requested permission against the permissions attached to any role linked to that user.

In everyday terms:

1. A **domain** names the kind of thing being acted on, such as `School`, `User`, or `Application`.
2. An **action** says what the person wants to do, such as `GET`, `CREATE`, or `UPDATE`.
3. A **permission** is one domain plus one action, such as `UPDATE:School`.
4. A **role** is a named collection of permissions, such as `SCHOOL`.
5. A **user-role link** says which roles a user has.
6. The **guard** checks the requested permission before allowing the operation to continue.

This is commonly called role-based access control, but the useful part is the simple chain above.

## The request path

For a normal protected operation, the path is:

```text
GraphQL request
  -> application-wide GqlAuthGuard
  -> verify the bearer token
  -> get the user identity from the token
  -> find the required domain and action
  -> search the user's linked roles for that permission
  -> allow the resolver or return an access error
```

The app-wide guard is registered in [src/app.module.ts](src/app.module.ts). `@UseGuards(GqlAuthGuard)` also appears on many resolvers or resolver methods. The guard is therefore wired globally and also explicitly at many endpoints. It converts a normal Nest request into a GraphQL request so it can read the GraphQL field name and request user.

## What each file does

| File | Job |
| --- | --- |
| [src/app.module.ts](src/app.module.ts) | Registers `GqlAuthGuard` as the application-wide guard (`APP_GUARD`) and provides the GraphQL context containing `req`. |
| [src/jwt/gqlauth.guard.ts](src/jwt/gqlauth.guard.ts) | Main decision point. Checks public markers, JWT authentication, permission metadata or inferred permissions, special bypasses, and then asks the permission service. |
| [src/jwt/jwt.strategy.ts](src/jwt/jwt.strategy.ts) | Reads the bearer token, verifies it with `JWT_SECRET`, rejects expired tokens, and makes the token's user ID, email, role, and names available as `req.user`. |
| [src/jwt/require-permission.decorator.ts](src/jwt/require-permission.decorator.ts) | Defines `@RequirePermission(domain, action)`, which puts the required pair on a resolver method for the guard to read. |
| [src/jwt/public.decorator.ts](src/jwt/public.decorator.ts) | Defines `@Public()`, which tells the guard to allow an operation without the normal JWT and permission checks. |
| [src/jwt/current-user.decorator.ts](src/jwt/current-user.decorator.ts) | Lets a resolver read the authenticated user from `req.user` using `@CurrentUser()`. It does not itself grant access. |
| [src/permission/permissions.service.ts](src/permission/permissions.service.ts) | Looks in the database for at least one user-role link whose role contains the requested domain/action permission. Also updates last-active time. |
| [src/permission/permissions.module.ts](src/permission/permissions.module.ts) | Makes the permission service available to the rest of the app. |
| [prisma/schema.prisma](prisma/schema.prisma) | Defines the database tables and allowed names for roles, domains, actions, permissions, and user-role links. |
| [prisma/seedRole.ts](prisma/seedRole.ts) | Creates all domain/action combinations and the default `ADMIN`, `SCHOOL`, and `STUDENT` role bundles. |
| [src/admin/team_management/roles/role.resolver.ts](src/admin/team_management/roles/role.resolver.ts) | Protects GraphQL operations for viewing, creating, changing, deleting, and assigning roles. |
| [src/admin/team_management/roles/role.service.ts](src/admin/team_management/roles/role.service.ts) | Performs role and permission database changes. |
| [src/admin/dto/role.dto.ts](src/admin/dto/role.dto.ts) | Defines the input and response shapes used by role management. |
| [src/admin/team_management/team/team.resolver.ts](src/admin/team_management/team/team.resolver.ts) | Examples of permission checks on user management and invitation operations. |
| [src/auth/auth.service.ts](src/auth/auth.service.ts) | When users are registered or accept invitations, it also attaches a matching database role record where one exists. |

## Database shape

The relevant records in `prisma/schema.prisma` are:

- `DomainModel`: a list of protected kinds of things. Each name is unique.
- `ActionType`: a list of allowed actions. Each name is unique.
- `Permission`: joins one domain to one action. The pair is unique, so there is only one `UPDATE` permission for `School`, for example. Its display name is assembled as `ACTION:Domain`.
- `RoleEntity`: a named bundle of permissions. A role can contain many permissions, and the same permission can be reused by many roles.
- `UserRole`: a link between a user and a role. Its two IDs form the unique key, so the same role is not attached twice to the same user through this table.

The relationship allows more than one role per user. The regular permission check succeeds if **any** linked role has the requested permission. Permissions add together across a person's roles; there is no explicit “deny” permission or rule where a denial cancels an allowance.

The schema has two ideas that are easy to mix up:

- `User.role` is a fixed user category from the `Role` enum (`ADMIN`, `STUDENT`, `AGENT`, `SCHOOL`). It is also copied into the JWT and used by special bypass rules.
- `RoleEntity` is the editable database role bundle used by the normal permission lookup. It is related through `UserRole` and has its own name and permissions.

So the project has a broad user category and a separate, changeable permission bundle. Do not assume changing one automatically changes the other.

## Domains and actions

The names are enumerated in `prisma/schema.prisma`, which means the spelling must match exactly when a permission is created or checked.

Domains currently include: `Home`, `Invoice`, `User`, `Program`, `Audit`, `Invite`, `InviteUser`, `InviteSchool`, `Application`, `Requirement`, `Transaction`, `Subscription`, `School`, `Faq`, `AdmissionRequirement`, `ActivityAndFacility`, `Payment`, `Fee`, `RoleEntity`, `Account`, `ApplicationStatus`, `ApplicationNote`, `Notification`, `Wishlist`, and `Dashboard`.

Actions currently include: `CREATE`, `READ`, `UPDATE`, `DELETE`, `ADD`, `MODIFY`, `GET`, `REMOVE`, and `REGISTER`.

The action names are not reduced to a single standard vocabulary. For example, some resolvers use `GET`, some use `READ`, and some use `MODIFY` or `REMOVE`. A permission matches the exact action selected by that operation.

## How a resolver declares its rule

The clearest pattern is an explicit decorator. For example, in `role.resolver.ts`, `getAllRoles` uses `@RequirePermission('RoleEntity', 'GET')`, while `createRole` uses `@RequirePermission('RoleEntity', 'CREATE')`. The guard reads those two values and checks that exact pair.

Other examples:

- `team.resolver.ts`: user listing requires `User:GET`; changing a user's status requires `User:UPDATE`; inviting someone requires `Invite:CREATE`.
- `student_application.resolver.ts`: application operations explicitly state the application or requirement action.
- `school_portal/school_portal.resolver.ts`: school and requirement operations declare permissions for their matching domains.

Some operations omit `@RequirePermission`. The guard then tries to infer the rule from the GraphQL field name. It looks for an action word at the beginning (`get`, `create`, `update`, etc.) and a domain name in the rest of the field. This is convenient but fragile: naming or capitalization can change the result. If it cannot work out both pieces, the current guard returns `true` after authentication, without a role permission lookup. For sensitive operations, use the explicit decorator and make sure the guard is applied.

## What the guard checks, in order

1. If the handler has `@Public()`, it immediately allows the request. No JWT is required for that operation.
2. Otherwise it verifies the JWT. The token must be sent as `Authorization: Bearer <token>` and must not be expired.
3. It obtains the operation's required domain and action from `@RequirePermission`, or attempts to infer them from the GraphQL field name.
4. If it cannot infer a rule and there was no explicit decorator, it allows the authenticated request. This is a key behavior to be aware of.
5. Before the regular database lookup, it applies the role-category bypasses listed below.
6. Otherwise it asks `PermissionsService.userHasPermission` whether any role linked to this user includes the exact pair.
7. If no match exists, it raises a forbidden-access error. If a match exists, the resolver runs.

An unauthenticated request fails at the JWT step. A signed-in but unauthorized request fails at the permission step. These are different outcomes: “who are you?” versus “may you do this?”

## Special bypasses in this project

The guard has three explicit bypass conditions after token verification:

- Any user whose JWT `role` is `ADMIN` is allowed through every operation whose domain is `RoleEntity`, even without a matching `RoleEntity` permission in a database role bundle.
- Any user whose JWT `role` is `STUDENT` is allowed through **every operation that reaches the bypass section**, regardless of the operation's domain or action.
- An `ADMIN` is allowed through every operation in the `Application` domain.

The student bypass is broad: it is not limited to application operations. This is the actual code behavior and matters when copying the pattern. The bypass uses the role value from the JWT, rather than checking the editable `RoleEntity` assignments. These rules can therefore give access even when the database permission bundle would not.

## How default role permissions are created

`prisma/seedRole.ts` does the following:

1. Reads every domain enum value and creates its `DomainModel` row if missing.
2. Reads every action enum value and creates its `ActionType` row if missing.
3. Creates every possible domain/action pair as a `Permission` row. This is a broad catalog; creating a permission row does not grant it to anyone.
4. Creates or updates the three named roles `ADMIN`, `SCHOOL`, and `STUDENT`.
5. Attaches permissions to those roles:
   - `ADMIN` receives every permission in the catalog.
   - `SCHOOL` receives every action for its listed school-related domains.
   - `STUDENT` receives selected actions (`READ`, `GET`, `CREATE`, `ADD`, `UPDATE`, `MODIFY`) for its listed domains.

The seed uses `set`, which replaces the role's current permission links with the selected set each time the seed runs. Custom changes to those built-in roles may therefore be overwritten on a later seed run. The seed's `isDefault` value is present in the in-memory role list, but the upsert shown here does not write `isDefault` to the database.

The role DTO includes a `userType` input, and the README example sends one, but `RoleService.createRole` does not use it. Role assignment and permission checks do not filter by that value.

## How roles get attached to users

Registration and invitation acceptance in `src/auth/auth.service.ts` create a `UserRole` link when they find a `RoleEntity` whose name matches the user's category (for example, `STUDENT` or `SCHOOL`). If the matching role row is absent, that code path does not create the link. The role seed is therefore part of setting up the expected default access.

`RoleService.assignRoleToUser` can attach another role to an existing user. It checks that both user and role exist, then creates the link if it does not already exist. It does not remove other roles.

## A concrete example

Suppose a resolver method declares:

```ts
@RequirePermission('School', 'UPDATE')
```

The guard asks the database: “Does this user's linked role bundle contain the permission whose domain is `School` and action is `UPDATE`?” If yes, the resolver can run. If not, access is rejected, except when one of the special bypasses applies. The permission can be granted by any one of the user's roles.

To add a new protected operation in another project, the equivalent steps are:

1. Choose a stable domain name and action name.
2. Ensure their pair exists in your permission catalog.
3. Attach that permission to the intended role or roles.
4. Attach the role to the user.
5. Put an explicit permission declaration on the operation.
6. Run the shared guard before the operation and reject when no assigned role matches.

## What is useful to reuse

- Keep permission names small and consistent: one resource plus one action.
- Keep the access decision in one shared guard so endpoints follow the same rule.
- Put permissions on roles, then attach roles to people. This avoids repeating a long list for every user.
- Use explicit declarations on each protected operation so a reviewer can see the rule beside the operation.
- Keep role assignment and role editing behind permissions of their own, as `RoleResolver` does.
- Keep the permission check in a small service, which makes the lookup reusable and easier to explain.

## Behaviors to decide deliberately when copying it

These are current project behaviors, not claims that every project should copy them:

- **Unrecognized operations are allowed after login.** The guard returns `true` if automatic name matching cannot find a domain/action. A stricter design would reject a protected operation that has no declared rule, while making public operations explicit.
- **The student bypass is very broad.** It allows all domains/actions that reach the bypass section for a `STUDENT` token. Scope any bypass to exact operations or domain/action pairs if that is not intended.
- **There are two role systems.** The JWT role category controls bypasses; database `RoleEntity` assignments control normal checks. Choose whether to keep these separate and document how changes take effect.
- **The token holds a role snapshot.** The JWT strategy uses the role claim already inside the token. Changing a user's category may not affect an already-issued token until it expires or is replaced. The normal database role-permission lookup is performed at request time, so role permission edits and role assignments are read from the database on subsequent checks.
- **The school seed grants every action for each selected domain.** That can be broader than the comment or product intention suggests. Review the actual list of pairs, not just the role description.
- **Some endpoints rely on inferred permissions and some use only authentication.** An inventory of resolvers is needed when applying this pattern consistently.
- **The `ADMIN` seed grants all catalog entries.** Adding a new action/domain pair and reseeding broadens `ADMIN` automatically.

## A short review checklist for another project

- Does every private operation require a valid identity?
- Does every private operation explicitly name its domain and action?
- Are public operations deliberately marked public?
- Do role bundles contain only the actions the role needs?
- Can an account have several roles, and should their permissions combine?
- Are bypass rules narrow, named, and documented?
- How quickly should role changes take effect?
- Are role creation, editing, assignment, and deletion themselves protected?
- Is there a safe default when a rule is missing? Prefer rejecting access over silently allowing it.

## Source locations to start reading

For a quick tour, read these in order:

1. `src/app.module.ts` — where the shared guard is installed.
2. `src/jwt/gqlauth.guard.ts` — the full allow/deny decision.
3. `src/jwt/require-permission.decorator.ts` — how a resolver states its rule.
4. `src/permission/permissions.service.ts` — the database lookup.
5. `prisma/schema.prisma` — the data relationships and name lists.
6. `prisma/seedRole.ts` — initial role bundles.
7. `src/admin/team_management/roles/role.resolver.ts` and `role.service.ts` — management of roles and assignments.
8. `src/admin/team_management/team/team.resolver.ts` — ordinary endpoint examples.

