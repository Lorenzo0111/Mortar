import { Group, Path, pattern, Theme, themes } from "@mortar-build/core";
import { House, Tower, Well } from "@mortar-build/kit-medieval";

/** A small village square from kit-medieval parts: three houses, a tower and a well. */
export default function Village() {
  const road = pattern({ gravel: 3, dirt_path: 4, coarse_dirt: 1, cobblestone: 1 });
  return (
    <Theme value={themes.medieval}>
      <House at={[0, 0, 0]} size={[9, 7]} chimney />
      <House at={[13, 0, 0]} size={[11, 7]} floors={2} roof="hip" />
      <House at={[28, 0, 0]} size={[9, 9]} theme={themes.nordic} />
      <Group at={[2, 0, 18]}>
        <Tower radius={3} height={14} />
      </Group>
      <Well at={[16, 0, 12]} />
      <Path points={[[4, 9], [4, 11], [32, 11], [32, 10]]} width={3} material={road} />
      <Path points={[[18, 8], [18, 11]]} width={1} material={road} />
    </Theme>
  );
}
