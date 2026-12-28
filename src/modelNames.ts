import { EVERYONE } from "@t3tools/shared/wrappedEveryone";
import { WRAPPED_VENDOR_NAMES, wrappedModelName } from "@t3tools/shared/wrappedReport";
import manifest from "../vendor/t3code/apps/server/src/provider/model-manifest.json" with { type: "json" };

export interface NamedModel {
  readonly slug: string;
  readonly name: string;
}

const DATED_SNAPSHOT = /-\d{8}$/u;
const EFFORT_SUFFIX = /-(?:minimal|low|medium|high|xhigh|max)$/u;

/** 本家の `ProviderDimensions.ts` の `modelIdCandidates` と同じ。 */
export function modelIdCandidates(model: string): ReadonlyArray<string> {
  const leaf = model.slice(model.lastIndexOf("/") + 1);
  return [model, leaf, leaf.replace(DATED_SNAPSHOT, ""), leaf.replace(EFFORT_SUFFIX, "")];
}

const MANIFEST_MODELS: ReadonlyMap<string, NamedModel> = new Map(
  Object.values(
    manifest.providers as Record<
      string,
      { models: ReadonlyArray<{ slug: string; name: string; aliases?: ReadonlyArray<string> }> }
    >,
  ).flatMap(({ models }) =>
    models.flatMap(({ slug, name, aliases = [] }) =>
      [slug, ...aliases].map((id) => [id, { slug, name }] as const),
    ),
  ),
);

/** 本家の `modelNames.ts` と同じ順で名前を引く。名簿に無いモデルは名前を出さない。 */
export function resolveModel(driver: string, id: string): NamedModel | null {
  const candidates = modelIdCandidates(id.replace(/\[[^\]]*\]$/u, ""));
  const known = candidates.map((candidate) => MANIFEST_MODELS.get(candidate)).find(Boolean);
  if (known) return { slug: known.slug, name: wrappedModelName(known.name) };
  const vendor = WRAPPED_VENDOR_NAMES[driver];
  const isVendorModel = vendor !== undefined && /^(?:grok|composer|cursor|kiro|muse)/iu.test(id);
  return isVendorModel && !(id in EVERYONE.launched) ? { slug: id, name: vendor } : null;
}
