import { GAP } from "./bio.ts";
import { Sequence } from "../models/design.ts";
import { MsaResult } from "../models/api.ts";

// upload limits
// the alignment is parsed in the browser and submitted as part of the job
// spec, so keep the accepted size within what both can handle comfortably
export const MAX_MSA_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
export const MAX_MSA_NUM_SEQS = 100000;
export const MIN_MSA_QUERY_LENGTH = 20;
export const MAX_MSA_QUERY_LENGTH = 1000;

export const MSA_FILE_EXTENSIONS = [
  ".a3m",
  ".a2m",
  ".fasta",
  ".fas",
  ".fa",
  ".afa",
  ".aln",
  ".txt",
];

// standard amino acids; the target (first) sequence is restricted to these, as
// it defines the entity representation of the design job
const STANDARD_AA = "ACDEFGHIKLMNPQRSTVWY";

// characters that may occur in the remaining sequences of an uploaded
// alignment, in addition to gaps and insertions; X/B/Z/J/U/O are tolerated as
// ambiguous/non-standard residues
const VALID_UPLOAD_AA = STANDARD_AA + "XBZJUO";

// in a3m/a2m, insertions relative to the query are lower case; "." is an
// alternative gap character used in insert columns by some tools
const INSERT_GAP = ".";

// some servers pad generated alignment files with null terminators
const NULL_CHAR = String.fromCharCode(0);

export class MsaParseError extends Error {}

export interface ParsedMsa {
  // query (first) sequence without gaps/insertions, i.e. the target sequence
  // the alignment columns refer to
  query: string;
  // all sequences of the alignment (including the query as first entry), in
  // a3m convention: upper case/gap = match column, lower case = insertion
  seqs: Sequence[];
  // number of match columns, equals query.length
  numMatchColumns: number;
}

interface FastaRecord {
  id: string;
  seq: string;
}

/**
 * Parse FASTA-formatted text (including aligned FASTA, A2M and A3M) into records.
 */
export const readFasta = (text: string): FastaRecord[] => {
  const records: FastaRecord[] = [];
  let currentId: string | null = null;
  let currentSeq: string[] = [];

  const flush = () => {
    if (currentId !== null) {
      records.push({ id: currentId, seq: currentSeq.join("") });
    }
  };

  // strip null terminators (as present in some server-generated files) and
  // normalize line endings
  const lines = text
    .split(NULL_CHAR)
    .join("")
    .split(/\r\n|\r|\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith(";")) continue;

    if (line.startsWith(">")) {
      flush();
      currentId = line.substring(1).trim();
      currentSeq = [];
    } else {
      if (currentId === null) {
        throw new MsaParseError(
          'File does not start with a FASTA header line (">")',
        );
      }
      currentSeq.push(line.replace(/\s/g, ""));
    }
  }
  flush();

  return records;
};

const matchStates = (seq: string): string =>
  // remove insertions: lower case letters and insert gaps
  seq.replace(/[a-z.]/g, "");

const hasLowerCase = (seq: string): boolean => /[a-z]/.test(seq);

const toPlainFasta = (records: FastaRecord[]): FastaRecord[] =>
  records.map(({ id, seq }) => ({
    id: id,
    // no insertions: upper case everything and treat "." as a gap character,
    // so that soft-masked sequences and files using "." as their only gap
    // character are interpreted as intended
    seq: seq.toUpperCase().split(INSERT_GAP).join(GAP),
  }));

/**
 * Index of the first sequence whose number of alignment (match) columns
 * deviates from the query, or null if the alignment is consistent.
 */
const firstInconsistentIndex = (records: FastaRecord[]): number | null => {
  const numQueryColumns = matchStates(records[0].seq).length;
  const index = records.findIndex(
    (record) => matchStates(record.seq).length !== numQueryColumns,
  );
  return index === -1 ? null : index;
};

/**
 * Determine how to read an uploaded alignment and return its sequences in a
 * consistent form.
 *
 * Alignments that mark insertions relative to the query with lower case
 * letters (a3m/a2m) are kept as they are; everything else is read as plain
 * (aligned) FASTA. A file that looks like a3m but is not consistent when read
 * that way is retried as plain FASTA, which covers alignments containing
 * soft-masked (lower case) sequences.
 *
 * @throws MsaParseError if the alignment is inconsistent under any reading
 */
const interpretRecords = (records: FastaRecord[]): FastaRecord[] => {
  const looksLikeA3m =
    !hasLowerCase(records[0].seq) && records.some((r) => hasLowerCase(r.seq));

  const candidates = looksLikeA3m
    ? [records, toPlainFasta(records)]
    : [toPlainFasta(records)];

  for (const candidate of candidates) {
    if (firstInconsistentIndex(candidate) === null) {
      return candidate;
    }
  }

  // report the deviation for the most likely reading of the file
  const primary = candidates[0];

  const index = firstInconsistentIndex(primary)!;
  throw new MsaParseError(
    `Inconsistent alignment length: sequence ${index + 1} ("${primary[index].id}") has ` +
      `${matchStates(primary[index].seq).length} alignment columns, but the query has ` +
      `${matchStates(primary[0].seq).length}. If this file holds several alignments — as ` +
      `alignments for complexes do, one per chain — please upload only one of them.`,
  );
};

/**
 * Convert a set of aligned sequences into a3m convention, i.e. a gapless query
 * sequence with all columns that are gapped in the query turned into
 * insertions. Sequences that are already in a3m form (gapless query) are
 * returned unchanged.
 */
const toA3mConvention = (records: FastaRecord[]): FastaRecord[] => {
  const query = records[0].seq;

  // determine which match columns are gaps in the query; note that insert
  // columns are not aligned across sequences, so only match columns matter
  const queryMatchStates = matchStates(query);
  if (!queryMatchStates.includes(GAP)) {
    return records;
  }

  const keepColumn = Array.from(queryMatchStates).map((char) => char !== GAP);

  return records.map(({ id, seq }) => {
    const out: string[] = [];
    let matchIdx = 0;

    for (const char of seq) {
      if (/[a-z.]/.test(char)) {
        // insertion, carry over as is
        out.push(char);
      } else {
        if (keepColumn[matchIdx]) {
          out.push(char);
        } else if (char !== GAP) {
          // column is a gap in the query: residues become insertions
          out.push(char.toLowerCase());
        }
        matchIdx++;
      }
    }

    return { id, seq: out.join("") };
  });
};

/**
 * Parse and validate a user-uploaded multiple sequence alignment in FASTA/A2M/A3M
 * format. The first sequence of the file is interpreted as the query (target)
 * sequence that all alignment columns refer to.
 *
 * @throws MsaParseError if the file cannot be interpreted as a valid alignment
 */
export const parseMsa = (text: string): ParsedMsa => {
  const rawRecords = readFasta(text);

  if (rawRecords.length === 0) {
    throw new MsaParseError(
      "No sequences found; expected a FASTA, A2M or A3M alignment",
    );
  }

  if (rawRecords.length > MAX_MSA_NUM_SEQS) {
    throw new MsaParseError(
      `Alignment contains too many sequences (${rawRecords.length}, maximum: ${MAX_MSA_NUM_SEQS})`,
    );
  }

  // validate alphabet before any further processing, so that users get a
  // pointed error message rather than a length mismatch further down
  const validChars = new Set([
    ...VALID_UPLOAD_AA,
    ...VALID_UPLOAD_AA.toLowerCase(),
    GAP,
    INSERT_GAP,
  ]);

  rawRecords.forEach((record, index) => {
    if (record.seq.length === 0) {
      throw new MsaParseError(
        `Sequence ${index + 1} ("${record.id}") is empty`,
      );
    }
    for (const char of record.seq) {
      if (!validChars.has(char)) {
        throw new MsaParseError(
          `Invalid character "${char}" in sequence ${index + 1} ("${record.id}")`,
        );
      }
    }
  });

  const records = toA3mConvention(interpretRecords(rawRecords));

  const query = matchStates(records[0].seq);
  if (query.includes(GAP)) {
    // should not happen after conversion, defensive check
    throw new MsaParseError("Query sequence must not contain gaps");
  }

  if (query.length < MIN_MSA_QUERY_LENGTH) {
    throw new MsaParseError(
      `Query sequence too short (${query.length} residues, minimum: ${MIN_MSA_QUERY_LENGTH})`,
    );
  }

  if (query.length > MAX_MSA_QUERY_LENGTH) {
    throw new MsaParseError(
      `Query sequence too long (${query.length} residues, maximum: ${MAX_MSA_QUERY_LENGTH})`,
    );
  }

  // the query defines the target sequence of the design job, which must consist
  // of standard amino acids (ambiguous residues are only allowed in the
  // remaining sequences of the alignment)
  const nonStandard = Array.from(query).find(
    (char) => !STANDARD_AA.includes(char),
  );
  if (nonStandard !== undefined) {
    throw new MsaParseError(
      `Query sequence contains "${nonStandard}", which is not a standard amino acid; ` +
        `the first sequence of the alignment is used as your target protein and must not ` +
        `contain ambiguous residues`,
    );
  }

  const seqs: Sequence[] = records.map((record, index) => ({
    // normalize insert gaps to the a3m convention of omitting them
    seq: record.seq.split(INSERT_GAP).join(""),
    id: record.id !== "" ? record.id : `sequence_${index + 1}`,
    key: null,
    type: "protein",
    metadata: {},
  }));

  return {
    query: query,
    seqs: seqs,
    numMatchColumns: query.length,
  };
};

/**
 * Restrict an alignment to a region of the query sequence (one-based, inclusive
 * indices into ParsedMsa.query).
 *
 * Insertions are dropped in the process, as they are only defined relative to
 * the full-length query; the returned alignment therefore consists of match
 * columns only (which is valid a3m).
 */
export const sliceMsaToRegion = (
  msa: ParsedMsa,
  start: number,
  end: number,
): Sequence[] => {
  if (start < 1 || end > msa.numMatchColumns || start > end) {
    throw new MsaParseError(
      `Invalid region (${start}-${end}) for alignment with ${msa.numMatchColumns} columns`,
    );
  }

  // nothing to do if the full query is selected
  if (start === 1 && end === msa.numMatchColumns) {
    return msa.seqs;
  }

  return msa.seqs.map((seq) => ({
    ...seq,
    seq: matchStates(seq.seq).substring(start - 1, end),
  }));
};

/**
 * Drop sequences that do not contribute any residue to the selected region, as
 * these carry no information for modelling (the query is always kept).
 */
export const removeEmptySeqs = (seqs: Sequence[]): Sequence[] =>
  seqs.filter(
    (seq, index) =>
      index === 0 || matchStates(seq.seq).split(GAP).join("") !== "",
  );

/**
 * Assemble an MsaResult for an uploaded alignment restricted to the given region.
 * No taxonomy information is available for uploaded alignments, hence the
 * taxonomy report is null (which disables taxonomy-based filtering).
 */
export const msaResultFromUpload = (
  msa: ParsedMsa,
  start: number,
  end: number,
): MsaResult => ({
  seqs: removeEmptySeqs(sliceMsaToRegion(msa, start, end)),
  taxonomyReport: null,
});
