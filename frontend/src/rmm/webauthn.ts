import { rmmPost } from "./api";

export function b64urlToBytes(s: string): Uint8Array {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function bytesToB64url(b: ArrayBuffer | Uint8Array): string {
  const bytes = b instanceof Uint8Array ? b : new Uint8Array(b);
  let bin = "";
  for (const x of bytes) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// BufferSource wants an ArrayBuffer-backed view; copy so the types hold.
const buf = (s: string): ArrayBuffer => b64urlToBytes(s).slice().buffer as ArrayBuffer;

interface BeginResponse {
  challenge_id: string;
  challenge_b64url: string;
  rp_id: string;
  rp_name?: string;
  // shortcut: the user field shape is not pinned by the plan; id is read as base64url, names are optional.
  user: { id: string; name: string; display_name?: string };
  pub_key_cred_params?: PublicKeyCredentialParameters[];
  attestation?: AttestationConveyancePreference;
  // The RMM sends snake_case (user_verification, resident_key), which browsers ignore.
  authenticator_selection?: { resident_key?: ResidentKeyRequirement };
  exclude_credentials_b64url?: string[];
}

const DEFAULT_PARAMS: PublicKeyCredentialParameters[] = [
  { type: "public-key", alg: -7 },
  { type: "public-key", alg: -8 },
];

/** Registers a hardware key on the PSA origin: begin and finish go through the PSA proxy. */
export async function registerKey(): Promise<void> {
  const b = await rmmPost<BeginResponse>("technicians/me/credentials/register/begin");
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: buf(b.challenge_b64url),
      rp: { id: b.rp_id, name: b.rp_name ?? b.rp_id },
      user: { id: buf(b.user.id), name: b.user.name, displayName: b.user.display_name ?? b.user.name },
      pubKeyCredParams: b.pub_key_cred_params?.length ? b.pub_key_cred_params : DEFAULT_PARAMS,
      attestation: b.attestation ?? "direct",
      // The agent refuses a shell without user verification (the key's PIN), so it is always required.
      authenticatorSelection: { userVerification: "required", residentKey: b.authenticator_selection?.resident_key ?? "discouraged" },
      excludeCredentials: (b.exclude_credentials_b64url ?? []).map((id) => ({ type: "public-key" as const, id: buf(id) })),
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new DOMException("No credential returned", "NotAllowedError");
  const r = cred.response as AuthenticatorAttestationResponse;
  await rmmPost("technicians/me/credentials/register/finish", {
    challenge_id: b.challenge_id,
    attestation_object_b64url: bytesToB64url(r.attestationObject),
    client_data_json_b64url: bytesToB64url(r.clientDataJSON),
  });
}

export interface ShellGrant { challenge_b64url: string; allow_credentials: string[]; rp_id: string }
export interface SignedGrant {
  credential_id_b64url: string;
  authenticator_data_b64url: string;
  client_data_json_b64url: string;
  signature_b64url: string;
}

/** Signs a shell grant challenge with a registered hardware key. */
export async function signGrant(grant: ShellGrant): Promise<SignedGrant> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: buf(grant.challenge_b64url),
      rpId: grant.rp_id,
      allowCredentials: grant.allow_credentials.map((id) => ({ type: "public-key" as const, id: buf(id) })),
      userVerification: "required", // the agent rejects an assertion without it
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new DOMException("No credential returned", "NotAllowedError");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    credential_id_b64url: bytesToB64url(cred.rawId),
    authenticator_data_b64url: bytesToB64url(r.authenticatorData),
    client_data_json_b64url: bytesToB64url(r.clientDataJSON),
    signature_b64url: bytesToB64url(r.signature),
  };
}
