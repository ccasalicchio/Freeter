/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginNpmProvenance } from '@common/base/plugin';
import { sanitizeDisplayText } from '@/infra/pluginProvider/npmRegistry';

/*
 * npm provenance (SLSA build attestations), INFORM ONLY. When a version has
 * `dist.attestations`, the registry serves a Sigstore bundle per attestation
 * at <registry>/-/npm/v1/attestations/<name>@<version>
 * (https://docs.npmjs.com/generating-provenance-statements). Freeter reads
 * the SLSA provenance statement out of it to show where the package says it
 * was built ("Built by GitHub Actions from <repo>@<commit>").
 *
 * Freeter does NOT verify the bundle's Sigstore signature (that needs the
 * Sigstore trust root via TUF, the Fulcio certificate chain and the Rekor
 * transparency log: the `sigstore` package and its dependency tree). So the
 * result is always shown as an UNVERIFIED claim. What Freeter does check is
 * that the claim is about this exact tarball: its subject must be
 * `pkg:npm/<name>@<version>` with the sha512 the (signature-verified)
 * registry metadata lists. A claim about anything else is reported as a
 * mismatch and its contents are not shown.
 */

export const npmProvenanceLimits = {
  maxResponseBytes: 1024 * 1024,
  maxPayloadBytes: 256 * 1024,
} as const;

export const slsaProvenanceV1 = 'https://slsa.dev/provenance/v1';
const attestationsPathPrefix = '/-/npm/v1/attestations/';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Where to fetch the attestations of a version: the PATH of
 * `dist.attestations.url` on the registry's own origin (as pacote does), so
 * the metadata can't send the request elsewhere. Undefined when the version
 * has none or the path is not an attestations path.
 */
export function npmAttestationsUrl(attestations: unknown, registryUrl: string): string | undefined {
  if (!isPlainObject(attestations) || typeof attestations.url !== 'string' || attestations.url.length > 1000) {
    return undefined;
  }
  let path: string;
  try {
    path = new URL(attestations.url).pathname;
  } catch {
    return undefined;
  }
  if (!path.startsWith(attestationsPathPrefix) || path.length === attestationsPathPrefix.length || path.includes('/..')) {
    return undefined;
  }
  return new URL(path, registryUrl.replace(/\/+$/, '') + '/').href;
}

/** The package URL npm puts in the attestation subject: `pkg:npm/%40scope/name@1.0.0` */
export function npmPurl(name: string, version: string): string {
  return `pkg:npm/${name.replace(/^@/, '%40')}@${version}`;
}

/** hex sha512 of a `sha512-<base64>` integrity */
function integrityHex(integrity: string): string {
  return Buffer.from(integrity.replace(/^sha512-/, ''), 'base64').toString('hex');
}

const reGithubRepo = /^https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const reGitlabRepo = /^https:\/\/gitlab\.com\/[A-Za-z0-9_.-]{1,100}(?:\/[A-Za-z0-9_.-]{1,100}){1,5}$/;
const reCommit = /^[0-9a-f]{40}$/;

function builderName(id: string): string | undefined {
  if (id.startsWith('https://github.com/actions/runner')) {
    return 'GitHub Actions';
  }
  if (id.startsWith('https://gitlab.com/')) {
    return 'GitLab CI/CD';
  }
  return undefined;
}

/**
 * Reads the SLSA v1 provenance claim of an attestations response. Never
 * throws: a malformed response is `unavailable`.
 */
export function parseNpmProvenance(json: unknown, name: string, version: string, integrity: string): PluginNpmProvenance {
  if (!isPlainObject(json) || !Array.isArray(json.attestations)) {
    return { status: 'unavailable' };
  }
  const att = json.attestations.find(a => isPlainObject(a) && a.predicateType === slsaProvenanceV1);
  if (!isPlainObject(att) || !isPlainObject(att.bundle) || !isPlainObject(att.bundle.dsseEnvelope)) {
    return { status: 'none' };
  }
  const env = att.bundle.dsseEnvelope;
  if (env.payloadType !== 'application/vnd.in-toto+json' || typeof env.payload !== 'string'
    || env.payload.length > npmProvenanceLimits.maxPayloadBytes) {
    return { status: 'unavailable' };
  }
  let statement: unknown;
  try {
    statement = JSON.parse(Buffer.from(env.payload, 'base64').toString('utf8'));
  } catch {
    return { status: 'unavailable' };
  }
  if (!isPlainObject(statement) || statement.predicateType !== slsaProvenanceV1
    || !Array.isArray(statement.subject) || !isPlainObject(statement.predicate)) {
    return { status: 'unavailable' };
  }
  const subject = statement.subject[0];
  const digest = isPlainObject(subject) && isPlainObject(subject.digest) ? subject.digest.sha512 : undefined;
  if (statement.subject.length !== 1 || !isPlainObject(subject) || subject.name !== npmPurl(name, version)
    || typeof digest !== 'string' || digest.toLowerCase() !== integrityHex(integrity)) {
    return { status: 'mismatch' };
  }
  const pred = statement.predicate;
  const def = isPlainObject(pred.buildDefinition) ? pred.buildDefinition : {};
  const ext = isPlainObject(def.externalParameters) ? def.externalParameters : {};
  const workflow = isPlainObject(ext.workflow) ? ext.workflow : {};
  const deps = Array.isArray(def.resolvedDependencies) ? def.resolvedDependencies : [];
  const dep0 = isPlainObject(deps[0]) ? deps[0] : {};
  const commit = isPlainObject(dep0.digest) ? dep0.digest.gitCommit : undefined;
  const run = isPlainObject(pred.runDetails) ? pred.runDetails : {};
  const builderId = isPlainObject(run.builder) ? run.builder.id : undefined;
  const repository = typeof workflow.repository === 'string' ? workflow.repository : '';
  const builder = typeof builderId === 'string' ? builderName(builderId) : undefined;
  if (!builder || !(reGithubRepo.test(repository) || reGitlabRepo.test(repository))
    || typeof commit !== 'string' || !reCommit.test(commit)) {
    return { status: 'unavailable' };
  }
  const path = sanitizeDisplayText(workflow.path, 200);
  return {
    status: 'claim',
    builder,
    repository,
    commit,
    ...(path ? { workflow: path } : {}),
  };
}
