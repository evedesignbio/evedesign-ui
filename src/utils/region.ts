export const MIN_REGION_LENGTH = 20;
export const MAX_REGION_LENGTH = 1000;

/**
 * Target sequence with a selected region (one-based indexing, end inclusive)
 */
export interface SeqWithRegion {
  seq: string;
  start: number;
  end: number;
}

/**
 * Validate a region selection; returns an error message or null if the
 * selection is valid.
 */
export const regionSelectionError = (
  regionStart: number | null,
  regionEnd: number | null,
): string | null => {
  if (regionStart === null || regionEnd === null) {
    return "Complete your region selection";
  }

  const regionLength = regionEnd - regionStart + 1;
  if (regionLength < MIN_REGION_LENGTH) {
    return `Selected region is too short (minimum: ${MIN_REGION_LENGTH} positions)`;
  }
  if (regionLength > MAX_REGION_LENGTH) {
    return `Selected region is too long (maximum: ${MAX_REGION_LENGTH} positions)`;
  }

  return null;
};
