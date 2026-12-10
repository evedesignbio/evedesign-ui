import { useEffect, useState } from "react";
import {
  Anchor,
  Blockquote,
  Button,
  Group,
  Space,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useHashLocation } from "wouter/use-hash-location";
import { NO_UNIPROT_QUERY, SUBMISSION_NOTE } from "../../config.ts";
import { MsaResult } from "../../models/api.ts";
import { AlignmentUpload } from "./msaupload.tsx";
import { ParsedMsa, msaResultFromUpload } from "../../utils/msa.ts";
import { RegionSelector } from "./region.tsx";
import { SeqWithRegion, regionSelectionError } from "../../utils/region.ts";

const UNIPROT_AC_REGEXP = RegExp(
  "^[OPQ][0-9][A-Z0-9]{3}[0-9]$|^[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$",
);
const UNIPROT_NAME_REGEXP = RegExp("^[A-Z0-9]{1,10}_[A-Z0-9]{1,5}$");
const AMINO_ACID_SEQ_REGEXP = RegExp("^[ACDEFGHIKLMNPQRSTVWY]+$");
const uniprotUrlForId = (id: string): string => {
  return `https://rest.uniprot.org/uniprotkb/${id}.fasta`;
};

const DEBOUNCE_TIME = 100;
const MIN_SEQ_LENGTH = 20;

interface SequenceInputProps {
  // msa is null if evolutionary sequences should be retrieved automatically,
  // and the parsed alignment if the user supplied their own
  setTarget: (targetSeq: SeqWithRegion, msa: MsaResult | null) => void;
}

export const SequenceInput = ({ setTarget }: SequenceInputProps) => {
  const [_hashLocation, hashNavigate] = useHashLocation();
  const [seqInput, setSeqInput] = useState("");
  const [debouncedSeqInput] = useDebouncedValue(seqInput, DEBOUNCE_TIME);

  // previously submitted jobs from local storage
  // const [jobList] = useJobList();

  // handle error message through state to avoid jitter upon reloading
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // alignment supplied by the user; takes precedence over the input field, as
  // its first sequence defines the target protein
  const [uploadedMsa, setUploadedMsa] = useState<ParsedMsa | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // selection start and end; one-based indexing and end index is inclusive
  const firstIndex = 1;
  const [regionStart, setRegionStart] = useState<number | null>(null);
  const [regionEnd, setRegionEnd] = useState<number | null>(null);

  // normalize input: make upper case and remove any whitespace
  const debouncedSeqInputUpper = debouncedSeqInput
    .replace(/\s/g, "")
    .toUpperCase();

  // does input look like a valid UniProt accession/name?
  const validUniprotId =
    UNIPROT_AC_REGEXP.test(debouncedSeqInputUpper) ||
    UNIPROT_NAME_REGEXP.test(debouncedSeqInputUpper);

  // does input look like a valid amino acid sequenceviewer?
  const validProteinSeq = AMINO_ACID_SEQ_REGEXP.test(debouncedSeqInputUpper);

  // only if input looks like it could be valid Uniprot ID/name, try to retrieve it
  // (may still fail, even if regexp matches)
  const seqQuery = useQuery({
    queryKey: ["seq", debouncedSeqInputUpper],
    queryFn: () =>
      fetch(uniprotUrlForId(debouncedSeqInputUpper)).then((res) => {
        if (!res.ok) {
          throw new Error("Sequence could not be retrieved");
        }
        return res.text();
      }),
    staleTime: Infinity,
    enabled: validUniprotId && !NO_UNIPROT_QUERY,
    retry: false,
  });

  let inputSeq: string | null = null;
  let error: string | null = null;

  // if we have a hypothetically valid uniprot identifier, status is determined by fetching results
  if (validUniprotId) {
    if (seqQuery.isError) {
      error = "Invalid identifier";
    } else if (seqQuery.isSuccess) {
      const [_, ...seqLines] = seqQuery.data.split("\n");
      inputSeq = seqLines.join("");
    }
    // note: not handling seqQuery.isPending on purpose
  } else {
    // otherwise, can only have a valid amino acid sequenceviewer or an error, unless input is empty
    if (validProteinSeq) {
      // make sure sequenceviewer is not too short
      if (debouncedSeqInputUpper.length < MIN_SEQ_LENGTH) {
        error = `Sequence too short (minimum length: ${MIN_SEQ_LENGTH} amino acids)`;
      } else {
        inputSeq = debouncedSeqInputUpper;
      }
    } else if (debouncedSeqInputUpper.length > 0) {
      error = "Invalid input";
    }
  }

  // avoid error message jitter while trying to load a Uniprot entry that looks like a valid ID but is not
  useEffect(() => {
    if (!seqQuery.isFetching) {
      setErrorMsg(error);
    }
  }, [error, seqQuery.isFetching]);

  // target protein comes from the uploaded alignment if there is one, and from
  // the input field otherwise
  const seq = uploadedMsa !== null ? uploadedMsa.query : inputSeq;

  // update region start/end if sequenceviewer changes
  useEffect(() => {
    if (seq !== null) {
      setRegionStart(firstIndex);
      setRegionEnd(firstIndex + seq.length - 1);
    }
  }, [seq]);

  const regionError = regionSelectionError(regionStart, regionEnd);

  const submissionNote = SUBMISSION_NOTE ? (
    <Blockquote color="blue" iconSize={38} radius={0}>
      {SUBMISSION_NOTE}
    </Blockquote>
  ) : null;

  return (
    <>
      <Title order={1}>Create new designs</Title>
      {uploadedMsa !== null ? (
        <>
          <Group justify="space-between">
            <Title order={4} c="blue">
              Your protein
            </Title>
            <Anchor
              size="sm"
              c="dimmed"
              onClick={() => {
                setUploadedMsa(null);
                setUploadedFileName(null);
              }}
            >
              Enter a sequence instead
            </Anchor>
          </Group>
          {submissionNote}
        </>
      ) : (
        <>
          <Title order={4} c="blue">
            Enter your protein
          </Title>
          {submissionNote}
          <Textarea
            size="md"
            placeholder={
              NO_UNIPROT_QUERY
                ? "Amino acid sequence"
                : "UniProt identifier, entry name or amino acid sequence"
            }
            autosize
            value={seqInput}
            onChange={(e) => setSeqInput(e.target.value)}
            error={errorMsg}
          />
        </>
      )}
      <AlignmentUpload
        msa={uploadedMsa}
        fileName={uploadedFileName}
        setAlignment={(msa, fileName) => {
          setUploadedMsa(msa);
          setUploadedFileName(fileName);
        }}
        clearAlignment={() => {
          setUploadedMsa(null);
          setUploadedFileName(null);
        }}
      />
      {seq ? (
        <>
          <Title order={4} c="blue">
            Choose protein model region (optional)
          </Title>
          <Text c="dimmed">
            Limiting your model to relevant subregions/domains can lead to
            better results and reduces computation time. Click on first residue
            to start selection, then on last residue to end selection.
            {uploadedMsa !== null
              ? " Selecting a subregion restricts your alignment to the corresponding columns."
              : ""}
          </Text>
          <Space />
          <RegionSelector
            seq={seq}
            regionStart={regionStart}
            regionEnd={regionEnd}
            setRegionStart={setRegionStart}
            setRegionEnd={setRegionEnd}
          />
          <Space />
          <Button
            variant="filled"
            size="md"
            mb={"lg"}
            disabled={regionError !== null}
            onClick={() => {
              setTarget(
                { seq: seq, start: regionStart!, end: regionEnd! },
                uploadedMsa !== null
                  ? msaResultFromUpload(uploadedMsa, regionStart!, regionEnd!)
                  : null,
              );
              hashNavigate("/designspec"); // allow to navigate back to first part of submission form
            }}
          >
            {regionError === null ? "Continue to next step" : regionError}
          </Button>
        </>
      ) : null}
      {/*{jobList.length > 0 ? (
        <>
          <Space h="xl" />
          <Button variant="subtle" component={Link} href="/results">
            Previously submitted jobs...
          </Button>
        </>
      ) : null}*/}
    </>
  );
};

export interface MsaOrStructureErrorProps {
  reset: () => void;
  // no sequence search is run if the user supplied their own alignment
  uploadedMsa?: boolean;
}

export const MsaOrStructureError = ({
  reset,
  uploadedMsa = false,
}: MsaOrStructureErrorProps) => {
  const queryClient = useQueryClient();
  return (
    <>
      <Title order={1}>Error :(</Title>
      <Text>
        {uploadedMsa
          ? "Something went wrong while trying to fetch structures from the FoldSeek web server."
          : "Something went wrong while trying to fetch sequences and structures from the MMseqs and FoldSeek web servers."}{" "}
        If you tried many inputs in a short time, you may have hit their rate
        limit. Please try again later.
      </Text>
      <Group>
        <Button onClick={reset} variant={"outline"}>
          Back to submission
        </Button>
        <Button onClick={() => queryClient.invalidateQueries()}>Retry</Button>
      </Group>
    </>
  );
};
