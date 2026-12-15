export interface ModelFilter {
  filter?: string;
  value?: string;
  category?: string;
}

export interface StripcashModel {
  id?: string | number;
  username?: string;
  displayName?: string;
  name?: string;
  subject?: string;
  previewUrl?: string;
  snapshotUrl?: string;
  popularSnapshotUrl?: string;
  avatarUrl?: string;
  streamUrl?: string;
  hlsUrl?: string;
  embedUrl?: string;
  roomUrl?: string;
  url?: string;
  link?: string;
  affiliateUrl?: string;
  avatar?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  viewersCount?: number;
  usersCount?: number;
  age?: number | null;
  ethnicity?: string | null;
  bodyType?: string | null;
  tags?: string[] | null;
  isVr?: boolean | null;
  isMobile?: boolean | null;
  isLovense?: boolean | null;
  isNew?: boolean | null;
  isHd?: boolean | null;
  gender?: string | null;
  country?: string | null;
  status?: string | null;
}

const TAG_ALIASES: Record<string, string> = {
  ukrainian: "ukrainian",
  bdsm: "bdsm",
  young: "young",
  "young 22+": "young",
  milf: "milf",
  mature: "mature",
  asian: "asian",
  ebony: "ebony",
  latina: "latina",
  white: "white",
  skinny: "skinny",
  petite: "skinny",
  athletic: "athletic",
  fit: "athletic",
  curvy: "curvy",
  bbw: "bbw",
  "interactive toy": "lovense",
  lovense: "lovense",
  mobile: "mobile",
  outdoor: "outdoor",
  girls: "girls",
  solo: "girls",
  couple: "couples",
  couples: "couples",
  "vr cams": "vr",
  vr: "vr",
  new: "new",
  "new models": "new",
  "ticket shows": "tickets",
  tickets: "tickets",
};

export function isUnderageAgeLabel(value: string): boolean {
  const v = value.toLowerCase();
  return v.includes("teen") || v.includes("18");
}

export function mapSearchToTag(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (!v || isUnderageAgeLabel(v)) return null;
  return TAG_ALIASES[v] ?? null;
}

export function mapAgeToRange(value: string): [number, number] | null {
  const v = value.toLowerCase();
  if (isUnderageAgeLabel(v)) return null;
  if (v.includes("22") || v.includes("young")) return [22, 29];
  if (v.includes("milf")) return [30, 39];
  if (v.includes("mature")) return [40, 99];
  return null;
}

export function mapAgeToApiParam(value: string): string | null {
  const v = value.toLowerCase();
  if (isUnderageAgeLabel(v)) return null;
  if (v.includes("22") || v.includes("young")) return "young";
  if (v.includes("milf")) return "milf";
  if (v.includes("mature")) return "mature";
  return null;
}

export function mapEthnicityToApi(value: string): string | null {
  const v = value.toLowerCase();
  if (v.includes("asian")) return "asian";
  if (v.includes("ebony") || v.includes("black")) return "ebony";
  if (v.includes("latina") || v.includes("hispanic")) return "latina";
  if (v.includes("white") || v.includes("caucasian")) return "white";
  return null;
}

export function mapBodyTypeToApi(value: string): string | null {
  const v = value.toLowerCase();
  if (v.includes("skinny") || v.includes("petite")) return "skinny";
  if (v.includes("athletic") || v.includes("fit")) return "athletic";
  if (v.includes("curvy")) return "curvy";
  if (v.includes("bbw")) return "bbw";
  return null;
}

const SPECIALS_MAP: Record<string, Record<string, string>> = {
  ukrainian: { tag: "ukrainian" },
  new: { isNew: "1" },
  vr: { broadcastVR: "1" },
  bdsm: { tag: "bdsm" },
  tickets: { goalEnabled: "1" },
};

export function getSpecialCategoryFilter(slug: string): Record<string, string> | null {
  return SPECIALS_MAP[slug.toLowerCase()] ?? null;
}

export function getSpecialCategoryLabel(slug: string): string {
  const labels: Record<string, string> = {
    ukrainian: "Ukrainian",
    new: "New Models",
    vr: "VR Cams",
    bdsm: "BDSM",
    tickets: "Ticket Shows",
  };
  return labels[slug.toLowerCase()] || slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function buildApiFilterParams(filter: ModelFilter): Record<string, string> {
  const params: Record<string, string> = {};

  if (filter.category) {
    const specialParams = getSpecialCategoryFilter(filter.category);
    if (specialParams) {
      Object.assign(params, specialParams);
    } else {
      const tag = mapSearchToTag(filter.category);
      if (tag && tag !== "vr" && tag !== "new" && tag !== "tickets") params.tag = tag;
      if (tag === "vr") params.broadcastVR = "1";
      if (tag === "new") params.isNew = "1";
      if (tag === "tickets") params.goalEnabled = "1";
    }
  }

  if (filter.filter && filter.value && !isUnderageAgeLabel(filter.value)) {
    const { filter: fType, value } = filter;

    if (fType === "Age") {
      const ageParam = mapAgeToApiParam(value);
      if (ageParam) params.tag = ageParam;
    } else if (fType === "Ethnicity") {
      const eth = mapEthnicityToApi(value);
      if (eth) params.tag = eth;
    } else if (fType === "Body Type") {
      const bt = mapBodyTypeToApi(value);
      if (bt) params.tag = bt;
    } else if (fType === "Tags") {
      const tagMap: Record<string, string> = {
        "interactive toy": "lovense",
        mobile: "mobile",
        outdoor: "outdoor",
      };
      const tagKey = tagMap[value.toLowerCase()];
      if (tagKey) params.tag = tagKey;
    }
  }

  return params;
}

export function matchesLiveSearch(model: StripcashModel, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const tags = Array.isArray(model.tags) ? model.tags : [];
  const haystack = [model.username, model.displayName, model.name, model.subject, ...tags]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function clientFilterModel(model: StripcashModel, filter: ModelFilter): boolean {
  if (!filter.filter && !filter.category) return true;

  if (filter.category) {
    const slug = filter.category.toLowerCase();
    if (slug === "vr" && model.isVr === false) return false;
    if (slug === "new" && model.isNew === false) return false;
    if (slug === "bdsm") {
      const tags = (model.tags || []).map((t) => t.toLowerCase());
      if (tags.length > 0 && !tags.some((t) => t.includes("bdsm"))) return false;
    }
    if (slug === "tickets") {
      const tags = (model.tags || []).map((t) => t.toLowerCase());
      if (tags.length > 0 && !tags.some((t) => t.includes("ticket") || t.includes("goal"))) return false;
    }
    if (slug === "ukrainian") {
      const country = (model.country || "").toLowerCase();
      const tags = (model.tags || []).map((t) => t.toLowerCase());
      const eth = (model.ethnicity || "").toLowerCase();
      const hasSignal = country || eth || tags.length > 0;
      if (
        hasSignal &&
        country !== "ua" &&
        country !== "ukraine" &&
        !eth.includes("white") &&
        !tags.some((t) => t.includes("ukrainian"))
      ) {
        return false;
      }
    }
  }

  if (filter.filter && filter.value) {
    if (isUnderageAgeLabel(filter.value)) return true;
    const { filter: fType, value } = filter;
    const v = value.toLowerCase();

    if (fType === "Age") {
      const range = mapAgeToRange(value);
      if (range && model.age != null) {
        const age = Number(model.age);
        return age >= range[0] && age <= range[1];
      }
      return true;
    }

    if (fType === "Ethnicity") {
      const eth = (model.ethnicity || "").toLowerCase();
      if (!eth) return true;
      return eth.includes(v) || eth.includes(mapEthnicityToApi(value) || "");
    }

    if (fType === "Body Type") {
      const bt = (model.bodyType || "").toLowerCase();
      if (!bt) return true;
      const apiVal = mapBodyTypeToApi(value);
      return bt.includes(v) || (apiVal ? bt.includes(apiVal) : false);
    }

    if (fType === "Tags") {
      const tags = Array.isArray(model.tags) ? model.tags : [];
      if (tags.length === 0) return true;
      if (v.includes("interactive toy")) return model.isLovense !== false;
      if (v.includes("mobile")) return model.isMobile !== false;
      if (v.includes("outdoor")) {
        return tags.some((t: string) => t.toLowerCase().includes("outdoor"));
      }
      return tags.some((t: string) => t.toLowerCase().includes(v));
    }
  }

  return true;
}
