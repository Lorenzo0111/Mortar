import { Block, Box, gradient, Repeat, Theme, themes } from "@mortar-build/core";

/** A stepped desert pyramid: shrinking sandstone layers with a darker base, an entrance carved into the front and a gold cap. */
export default function DesertPyramid() {
  const steps = 8;
  const base = 2 * steps + 1;
  const stone = gradient({ axis: "y", to: steps, stops: ["cut_sandstone", "sandstone", "smooth_sandstone"] });
  return (
    <Theme value={themes.desert}>
      <Repeat count={steps} step={[1, 1, 1]}>
        {(i) => <Box size={[base - 2 * i, 1, base - 2 * i]} material={stone} />}
      </Repeat>
      <Box from={[steps - 1, 0, base - 3]} to={[steps + 1, 2, base - 1]} material="air" />
      <Block at={[steps, 0, base - 4]} id="chiseled_sandstone" />
      <Block at={[steps, steps, steps]} id="gold_block" />
    </Theme>
  );
}
