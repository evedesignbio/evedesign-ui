import { useEffect, useState } from "react";
import { Container, LoadingOverlay, Loader, Stack, Text } from "@mantine/core";
import { useMmseqsMsa, useMmseqsSearch } from "../../api/mmseqs.ts";
import { useFoldseekResult, useFoldseekSearch } from "../../api/foldseek.ts";
import { MsaOrStructureError, SequenceInput } from "./sequence.tsx";
import { SeqWithRegion } from "../../utils/region.ts";
import { MsaResult } from "../../models/api.ts";
import { DesignSpecInput } from "./designspec.tsx";
import { useHashLocation } from "wouter/use-hash-location";

export const SubmissionPage = () => {
  // full target sequenceviewer with selected region as fed back by SequenceInput component
  const [targetSeq, setTargetSeq] = useState<SeqWithRegion | null>(null);

  // alignment uploaded by the user; if set, no homology search is run
  const [uploadedMsa, setUploadedMsa] = useState<MsaResult | null>(null);

  const setTarget = (seq: SeqWithRegion, msa: MsaResult | null) => {
    setTargetSeq(seq);
    setUploadedMsa(msa);
  };

  const reset = () => {
    setTargetSeq(null);
    setUploadedMsa(null);
  };

  // rudimentary navigation back to first submission page
  const [hashLocation, hashNavigate] = useHashLocation();
  useEffect(() => {
    if (targetSeq !== null && hashLocation === "/") {
      reset();
    } else if (targetSeq === null && hashLocation === "/designspec") {
      hashNavigate("/");
    }
  }, [hashLocation]);

  const targetSeqCut =
    targetSeq !== null
      ? targetSeq.seq.substring(targetSeq.start - 1, targetSeq.end)
      : null;

  // MMseqs and FoldSeek query submission and retrieval; the MMseqs homology
  // search is skipped if the user supplied their own alignment
  const seqSearch = useMmseqsSearch(uploadedMsa === null ? targetSeqCut : null);
  const msa = useMmseqsMsa(seqSearch.completed ? seqSearch.id : null);
  const foldseekSearch = useFoldseekSearch(targetSeqCut);
  const foldseekResult = useFoldseekResult(
    foldseekSearch.completed ? foldseekSearch.id : null,
  );

  // const anyError =
  //   seqSearch.error ||
  //   msa.isError ||
  //   foldseekSearch.error ||
  //   foldseekResult.isError;

  // uploaded alignments are available right away, otherwise wait for MMseqs
  const msaReady = uploadedMsa !== null || (msa.isSuccess && !!msa.data);
  const msaData = uploadedMsa !== null ? uploadedMsa : msa.data;

  const anyLoading =
    seqSearch.running ||
    foldseekSearch.running ||
    (uploadedMsa === null && msa.isLoading) ||
    foldseekResult.isLoading;

  const allCompleted =
    (uploadedMsa !== null || seqSearch.completed) &&
    foldseekSearch.completed &&
    msaReady &&
    foldseekResult.isSuccess;

  let render;

  if (targetSeq === null || anyLoading) {
    render = (
      <>
        <LoadingOverlay
          visible={anyLoading}
          zIndex={1000}
          overlayProps={{ radius: "sm", blur: 2, fixed: true }}
          loaderProps={{
            children: (
              <Stack align="center" m={"lg"} justify={"center"}>
                <Loader type="dots" size="xl" />
                <Text ta={"center"}>
                  {uploadedMsa === null
                    ? "Retrieving evolutionary sequences and 3D structures"
                    : "Retrieving 3D structures"}
                </Text>
              </Stack>
            ),
          }}
        />
        <SequenceInput setTarget={setTarget} />
      </>
    );
  } else if (allCompleted) {
    render = (
      <DesignSpecInput
        targetSeq={targetSeq}
        msa={msaData!}
        structures={foldseekResult.data!}
        seqSearchId={uploadedMsa === null ? seqSearch.id : null}
        structSearchId={foldseekSearch.id}
      />
    );
  } else {
    render = (
      <MsaOrStructureError reset={reset} uploadedMsa={uploadedMsa !== null} />
    );
  }

  return (
    <Container size="sm" pt="xl">
      <Stack>{render}</Stack>
    </Container>
  );
};
