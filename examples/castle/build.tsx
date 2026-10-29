import { Group, Theme, themes } from "@mortar-build/core";
import { CastleWall, Gate, Tower } from "@mortar-build/kit-medieval";

/** A small square castle: a gatehouse at the front, round corner towers at the back and thick walls between them. */
export default function Castle() {
  return (
    <Theme value={themes.medieval}>
      <Group at={[0, 0, 28]}>
        <Gate width={4} height={6} wallHeight={8} wing={5} />
      </Group>
      <Tower at={[0, 0, 0]} radius={3} height={12} top="crenellated" />
      <Tower at={[21, 0, 0]} radius={3} height={12} top="crenellated" />
      <CastleWall at={[7, 0, 2]} length={14} height={8} />
      <CastleWall at={[2, 0, 7]} length={19} height={8} axis="z" />
      <CastleWall at={[23, 0, 7]} length={19} height={8} axis="z" />
    </Theme>
  );
}
