import { fieldScrollTarget, type Frame } from './keyboard-geometry';

type ReadFrame = (receive: (bounds: Frame) => void) => void;

// All three rectangles must be in window coordinates. Keep the focus check
// next to the write: measurements can arrive after a modal closes or focus moves.
export function revealField(
  viewport: ReadFrame, input: ReadFrame, field: ReadFrame | null,
  offset: number, extraTopOffset: number, current: () => boolean, scrollTo: (y: number) => void,
) {
  viewport(port => {
    if (!current()) return;
    input(box => {
      if (!current()) return;
      const finish = (bounds: Frame) => {
        if (!current()) return;
        const y = fieldScrollTarget(port, bounds, box, offset, extraTopOffset);
        if (y !== null) scrollTo(y);
      };
      if (field) field(finish);
      else finish(box);
    });
  });
}
