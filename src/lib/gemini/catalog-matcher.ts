import { ExerciseConfig } from "@/types/exercise";
import {
  CatalogMatchStatus,
  ExtractedExerciseDraftItem,
  RawGeminiExtractedExercise,
} from "@/types/document-extraction";

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function singularizeToken(token: string): string {
  if (token.endsWith("ies") && token.length > 4) {
    return token.slice(0, -3) + "y";
  }
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 3) {
    return token.slice(0, -1);
  }
  return token;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "of",
  "to",
  "in",
  "on",
  "exercise",
  "exercises",
  "standing",
  "seated",
  "rehab",
  "rehabilitation",
  "left",
  "right",
  "bilateral",
  "unilateral",
]);

function significantTokens(input: string): string[] {
  return normalizeText(input)
    .split(" ")
    .map(singularizeToken)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export interface CatalogMatchResult {
  matched_catalog_exercise_id: string | null;
  matched_catalog_exercise_name: string | null;
  match_status: CatalogMatchStatus;
  reason?: string;
}

/**
 * Matches an extracted exercise name against the clinic's active exercise catalog.
 * Only assigns a catalog ID when a single reliable match exists.
 * Ambiguous or partial matches leave matched_catalog_exercise_id = null and flag for review.
 */
export function matchSingleExerciseToCatalog(
  sourceExerciseName: string,
  catalog: ExerciseConfig[]
): CatalogMatchResult {
  const normalizedSource = normalizeText(sourceExerciseName);
  if (!normalizedSource || catalog.length === 0) {
    return {
      matched_catalog_exercise_id: null,
      matched_catalog_exercise_name: null,
      match_status: "unmatched",
    };
  }

  // 1. Exact normalized name match
  const exactMatches = catalog.filter(
    (c) => normalizeText(c.name) === normalizedSource
  );
  if (exactMatches.length === 1) {
    return {
      matched_catalog_exercise_id: exactMatches[0].id,
      matched_catalog_exercise_name: exactMatches[0].name,
      match_status: "matched",
    };
  }

  // 2. Token-level reliable match: all significant tokens of catalog name appear in source
  //    (e.g., "Standing Bicep Curls (Left)" -> ["bicep", "curl"] matches "Bicep Curl")
  const sourceTokens = new Set(significantTokens(sourceExerciseName));
  if (sourceTokens.size === 0) {
    return {
      matched_catalog_exercise_id: null,
      matched_catalog_exercise_name: null,
      match_status: "unmatched",
    };
  }

  const fullTokenMatches: ExerciseConfig[] = [];
  const partialMatches: ExerciseConfig[] = [];

  for (const cat of catalog) {
    const catTokens = significantTokens(cat.name);
    if (catTokens.length === 0) continue;

    const matchedCount = catTokens.filter((t) => sourceTokens.has(t)).length;
    if (matchedCount === catTokens.length) {
      fullTokenMatches.push(cat);
    } else if (matchedCount > 0) {
      partialMatches.push(cat);
    }
  }

  if (fullTokenMatches.length === 1) {
    return {
      matched_catalog_exercise_id: fullTokenMatches[0].id,
      matched_catalog_exercise_name: fullTokenMatches[0].name,
      match_status: "matched",
    };
  }

  if (fullTokenMatches.length > 1 || partialMatches.length > 0) {
    return {
      matched_catalog_exercise_id: null,
      matched_catalog_exercise_name: null,
      match_status: "ambiguous",
      reason:
        fullTokenMatches.length > 1
          ? "Multiple catalog exercises matched the extracted wording."
          : "Only partial keyword overlap with catalog exercises; clinician selection required.",
    };
  }

  return {
    matched_catalog_exercise_id: null,
    matched_catalog_exercise_name: null,
    match_status: "unmatched",
  };
}

/**
 * Maps validated raw Gemini exercises into draft items matched against the catalog.
 * Preserves original wording and never invents missing clinical targets.
 */
export function mapExtractedExercisesWithCatalog(
  rawExercises: RawGeminiExtractedExercise[],
  catalog: ExerciseConfig[]
): ExtractedExerciseDraftItem[] {
  return rawExercises.map((raw, index) => {
    const match = matchSingleExerciseToCatalog(raw.source_exercise_name, catalog);

    const hasMissingCoreDosage =
      raw.target_sets === null ||
      raw.target_reps_per_set === null ||
      raw.frequency_per_week === null;

    const requiresManualReview =
      match.match_status !== "matched" ||
      raw.confidence_or_uncertainty !== "explicit" ||
      raw.body_side === "ambiguous" ||
      hasMissingCoreDosage;

    const uncertaintyReason =
      raw.uncertainty_reason ||
      match.reason ||
      (hasMissingCoreDosage && raw.confidence_or_uncertainty === "explicit"
        ? "One or more dosage fields (sets, reps, or weekly frequency) were not specified in the document."
        : null);

    return {
      order_index: index,
      source_exercise_name: raw.source_exercise_name,
      matched_catalog_exercise_id: match.matched_catalog_exercise_id,
      matched_catalog_exercise_name: match.matched_catalog_exercise_name,
      match_status: match.match_status,
      target_sets: raw.target_sets,
      target_reps_per_set: raw.target_reps_per_set,
      frequency_per_week: raw.frequency_per_week,
      duration_seconds: raw.duration_seconds,
      rest_duration_seconds: raw.rest_duration_seconds,
      body_side: raw.body_side,
      clinical_notes: raw.clinical_notes,
      source_page: raw.source_page,
      source_excerpt: raw.source_excerpt,
      confidence_or_uncertainty: raw.confidence_or_uncertainty,
      uncertainty_reason: uncertaintyReason,
      requires_manual_review: requiresManualReview,
    };
  });
}
