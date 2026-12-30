import test from "node:test";
import assert from "node:assert/strict";
import { generatePermissionDefinitions, PERMISSION_ACTIONS, PERMISSION_DOMAINS } from "../modules/rbac/rbac.constants";
import { Permission } from "../modules/rbac/models/permission.model";
import { RbacService } from "../modules/rbac/services/rbac.service";
import { User } from "../modules/auth/models/auth.model";
import { UserRoleAssignment } from "../modules/rbac/models/user-role.model";
import { Role } from "../modules/rbac/models/role.model";
import { RolePermission } from "../modules/rbac/models/role-permission.model";

test("permission catalogue generates the full domain/action Cartesian product", () => {
  const permissions = generatePermissionDefinitions();
  assert.equal(permissions.length, PERMISSION_DOMAINS.length * PERMISSION_ACTIONS.length);
  assert.deepEqual(permissions[0], {
    domain: PERMISSION_DOMAINS[0], action: PERMISSION_ACTIONS[0],
    name: `${PERMISSION_DOMAINS[0]}:${PERMISSION_ACTIONS[0]}`,
    description: `${PERMISSION_ACTIONS[0].toLowerCase()} ${PERMISSION_DOMAINS[0]}`,
  });
  assert.equal(new Set(permissions.map(permission => `${permission.domain}:${permission.action}`)).size, permissions.length);
});

test("permission catalogue includes combinations regardless of semantic fit", () => {
  const permissions = generatePermissionDefinitions(["Dashboard"], ["DELETE", "CREATE"]);
  assert.deepEqual(permissions.map(permission => permission.name), ["Dashboard:DELETE", "Dashboard:CREATE"]);
});

test("permission seed uses upserts for every catalogue entry on each run", async () => {
  const original = Permission.bulkWrite;
  const captured: unknown[][] = [];
  (Permission as any).bulkWrite = async (operations: unknown[]) => { captured.push(operations); return {}; };
  try {
    const service = new RbacService();
    assert.equal(await service.seedPermissions(), PERMISSION_DOMAINS.length * PERMISSION_ACTIONS.length);
    assert.equal(await service.seedPermissions(), PERMISSION_DOMAINS.length * PERMISSION_ACTIONS.length);
    assert.equal(captured.length, 2);
    for (const operations of captured) {
      assert.equal(operations.length, PERMISSION_DOMAINS.length * PERMISSION_ACTIONS.length);
      assert.ok(operations.every(operation => (operation as any).updateOne.upsert === true));
    }
  } finally { (Permission as any).bulkWrite = original; }
});

test("permission resolution combines active role mappings and excludes inactive roles", async () => {
  const originals = [User.findById, UserRoleAssignment.find, Role.find, RolePermission.find, Permission.find] as any[];
  const query = (value: unknown) => ({ select() { return this; }, lean: async () => value });
  (User as any).findById = () => query({ registrationType: undefined, agentApprovalStatus: undefined });
  (UserRoleAssignment as any).find = () => query([{ roleId: "r1" }, { roleId: "r2" }, { roleId: "inactive" }]);
  (Role as any).find = () => query([{ _id: "r1", name: "first" }, { _id: "r2", name: "second" }]);
  (RolePermission as any).find = () => query([{ permissionId: "p1" }, { permissionId: "p2" }]);
  (Permission as any).find = () => query([{ domain: "User", action: "READ" }, { domain: "Role", action: "CREATE" }]);
  try {
    const result = await new RbacService().resolvePermissions("507f1f77bcf86cd799439011");
    assert.deepEqual([...result].sort(), ["Role:CREATE", "User:READ"]);
  } finally {
    (User as any).findById = originals[0];
    (UserRoleAssignment as any).find = originals[1];
    (Role as any).find = originals[2];
    (RolePermission as any).find = originals[3];
    (Permission as any).find = originals[4];
  }
});
