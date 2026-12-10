import { useState } from "react";
import {
  ActionIcon,
  Anchor,
  Card,
  Group,
  Stack,
  Text,
  Tooltip,
  rem,
} from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { IconFileText, IconUpload, IconX } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { ellipsis } from "../../utils/helpers.ts";
import {
  MAX_MSA_FILE_SIZE,
  MSA_FILE_EXTENSIONS,
  MsaParseError,
  ParsedMsa,
  parseMsa,
} from "../../utils/msa.ts";
import "./dropzone.css";

export interface AlignmentUploadProps {
  // alignment currently in use, null if none has been supplied
  msa: ParsedMsa | null;
  fileName: string | null;
  setAlignment: (msa: ParsedMsa, fileName: string) => void;
  clearAlignment: () => void;
}

/**
 * Alternative to the automatic homology search: let users supply their own
 * multiple sequence alignment, offered as a secondary option underneath the
 * sequence input.
 *
 * Shows a single line of text until the upload is asked for, then a dropzone,
 * and a summary of the alignment once one has been read. The alignment itself
 * is held by the parent, which also owns region selection and submission.
 */
export const AlignmentUpload = ({
  msa,
  fileName,
  setAlignment,
  clearAlignment,
}: AlignmentUploadProps) => {
  const [dropzoneOpen, setDropzoneOpen] = useState(false);

  const handleDrop = (files: File[]) => {
    const file = files[0];
    if (file === undefined) return;

    file
      .text()
      .then((text) => {
        setAlignment(parseMsa(text), file.name);
      })
      .catch((error) => {
        notifications.show({
          title: "Invalid alignment",
          message:
            error instanceof MsaParseError
              ? error.message
              : "File could not be read as a sequence alignment",
          color: "red",
        });
      });
  };

  const handleReject = () => {
    notifications.show({
      title: "File not accepted",
      message: `Please upload a single alignment file (${MSA_FILE_EXTENSIONS.join(
        ", ",
      )}) of at most ${MAX_MSA_FILE_SIZE / (1024 * 1024)} MB`,
      color: "red",
    });
  };

  // an alignment is in use: summarize it instead of offering the upload again
  if (msa !== null) {
    return (
      <Card withBorder radius="md" padding="md">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <IconFileText size={22} opacity={0.6} />
            <Stack gap={2}>
              <Text size="sm" fw={500}>
                {fileName ?? "Uploaded alignment"}
              </Text>
              <Text size="xs" c="dimmed">
                {msa.seqs.length} sequences · target{" "}
                {ellipsis(msa.seqs[0].id!.split(/\s+/)[0], 30)} ·{" "}
                {msa.query.length} residues
              </Text>
            </Stack>
          </Group>
          <Tooltip label="Remove alignment">
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={() => {
                setDropzoneOpen(false);
                clearAlignment();
              }}
            >
              <IconX size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Card>
    );
  }

  // upload has not been asked for: keep it to a single line
  if (!dropzoneOpen) {
    return (
      <Anchor size="sm" onClick={() => setDropzoneOpen(true)}>
        Upload your own alignment instead
      </Anchor>
    );
  }

  return (
    <Stack gap={6}>
      <Dropzone
        onDrop={handleDrop}
        onReject={handleReject}
        maxFiles={1}
        maxSize={MAX_MSA_FILE_SIZE}
        // match on file extension; alignment formats have no dedicated MIME type
        accept={{ "text/plain": MSA_FILE_EXTENSIONS }}
        py="md"
        radius="md"
      >
        <Group justify="center" gap="sm" style={{ pointerEvents: "none" }}>
          <Dropzone.Accept>
            <IconUpload size={22} color="var(--mantine-color-blue-6)" />
          </Dropzone.Accept>
          <Dropzone.Reject>
            <IconX size={22} color="var(--mantine-color-red-6)" />
          </Dropzone.Reject>
          <Dropzone.Idle>
            <IconFileText size={22} opacity={0.5} />
          </Dropzone.Idle>
          <Stack gap={rem(2)}>
            <Text size="sm">Drop your alignment here or click to select</Text>
            <Text size="xs" c="dimmed">
              FASTA, A2M or A3M · the first sequence is used as your target
              protein
            </Text>
          </Stack>
        </Group>
      </Dropzone>
      <Anchor size="xs" c="dimmed" onClick={() => setDropzoneOpen(false)}>
        Cancel, collect evolutionary sequences automatically instead
      </Anchor>
    </Stack>
  );
};
