import { SequenceViewer } from "../../components/sequenceviewer";

interface RegionSelectorProps {
  seq: string;
  regionStart: number | null;
  regionEnd: number | null;
  setRegionStart: (start: number | null) => void;
  setRegionEnd: (start: number | null) => void;
}

export const RegionSelector = ({
  seq,
  regionStart,
  regionEnd,
  setRegionStart,
  setRegionEnd,
}: RegionSelectorProps) => {
  const handleClick = (pos: number) => {
    // if region end defined, click starts a new selection
    if (regionEnd) {
      setRegionStart(pos);
      setRegionEnd(null);
    } else {
      // start must be defined
      setRegionEnd(pos);
    }
    // note click to invalid position is impossible to disabled pointer events through CSS
  };

  const getPosStyle = (pos: number) => {
    const selectedClass =
      regionStart && regionEnd && pos >= regionStart && pos <= regionEnd
        ? "selected"
        : "";
    const selectableClass =
      regionEnd || pos >= regionStart! ? "selectable" : "unselectable";

    return selectedClass + " " + selectableClass;
  };

  return (
    <SequenceViewer
      seq={seq}
      firstIndex={1}
      handleClick={handleClick}
      getPosStyle={getPosStyle}
      chunkSize={10}
    />
  );
};
