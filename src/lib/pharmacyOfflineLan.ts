import api from "./api";
import { organizationPath } from "@/services/organization.service";
import type { DevicePublicKey, DeviceScope } from "./pharmacyOfflineDevice";

export interface LanOperatorPairInput {
  operatorId: string;
  counterId: string;
  actorId: string;
  shiftId: string;
  expectedDrawerRevision: number;
  publicKey: DevicePublicKey;
}

export interface OfflineLanAuthorityStatus {
  owned: boolean;
  hasHistory: boolean;
  authority: null | {
    authorityId: string;
    mode?: "single" | "lan_coordinator";
    state: string;
    revision: number;
    importedSequence: number;
    lanOperators?: Array<{ id: string; counterId: string; actorId: string; shiftId: string; drawerCode: string }>;
  };
}

const root = (scope: DeviceScope) =>
  organizationPath(`/pharmacy/locations/${encodeURIComponent(scope.locationId)}/offline-authority`, scope.organizationId);

export async function readOfflineLanAuthorityStatus(scope: DeviceScope, signal?: AbortSignal) {
  const res = await api.get(root(scope), { signal });
  return res.data?.data as OfflineLanAuthorityStatus;
}

export async function generateLanCounterKeyPair(): Promise<{ publicKey: DevicePublicKey; privateKeyJwk: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as DevicePublicKey;
  const priv = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return {
    publicKey: { kty: "EC", crv: "P-256", x: pub.x, y: pub.y },
    privateKeyJwk: priv,
  };
}

export async function readOfflineLanCoordinatorSeed(scope: DeviceScope, authorityId: string) {
  const res = await api.get(`${root(scope)}/${encodeURIComponent(authorityId)}/lan-seed`);
  return res.data?.data as { seed: Record<string, unknown> };
}

export async function importLanCoordinatorReceipt(scope: DeviceScope, payload: Record<string, unknown>) {
  const res = await api.post(`${root(scope)}/import`, payload);
  return res.data?.data as {
    commandId: string;
    digest: string;
    invoiceNumber: string;
    serverInvoiceId: string;
    sequence: number;
    authorityId: string;
  };
}
