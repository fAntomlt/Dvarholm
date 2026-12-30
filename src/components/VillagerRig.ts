import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { Season } from '../engine/types';

export type VillagerProfession = 'woodcutter' | 'miner' | 'farmer' | 'smith';

export interface ArticulatedVillager {
  root: Container;
  bodyGroup: Container;
  walkSprite: Sprite | null;
  walkFrames: Texture[];
  leftLeg: Container;
  rightLeg: Container;
  leftArm: Container;
  rightArm: Container;
  toolGraphic: Graphics;
  cloakGraphic: Graphics;
  profession: VillagerProfession;
}

const PROFESSION_TINT: Record<VillagerProfession, number> = {
  woodcutter: 0xdfe8d5,
  miner: 0xd6dce3,
  farmer: 0xfff3d9,
  smith: 0xf2d8cf,
};

const PROFESSION_PALETTE: Record<
  VillagerProfession,
  { tunic: number; pants: number; hat: number; accent: number }
> = {
  woodcutter: { tunic: 0x3b6338, pants: 0x4b3826, hat: 0x6b4726, accent: 0xc29152 },
  miner: { tunic: 0x5c4b3d, pants: 0x332b24, hat: 0x403830, accent: 0x8d9aa6 },
  farmer: { tunic: 0xb8893b, pants: 0x59422c, hat: 0xd6b56b, accent: 0x8c562b },
  smith: { tunic: 0x733126, pants: 0x382820, hat: 0x2b211c, accent: 0xd98032 },
};

/**
 * Hand-painted limb-animated medieval villager!
 * Cycles real stride/passing walk-frame sprites when walking (never static bouncing!),
 * carries an animated profession tool when working, and falls back to skeletal rig if textures aren't loaded.
 */
export function createArticulatedVillager(
  profession: VillagerProfession,
  walkFrames: Texture[] = [],
): ArticulatedVillager {
  const pal = PROFESSION_PALETTE[profession];
  const root = new Container();

  // Ground contact shadow
  const shadow = new Graphics();
  shadow.ellipse(0, 2, 12, 5.5).fill({ color: 0x100b06, alpha: 0.36 });
  root.addChild(shadow);

  const bodyGroup = new Container();
  root.addChild(bodyGroup);

  const leftLeg = new Container();
  const rightLeg = new Container();
  const leftArm = new Container();
  const rightArm = new Container();
  const cloakGraphic = new Graphics();
  const toolGraphic = new Graphics();

  let walkSprite: Sprite | null = null;

  if (walkFrames.length >= 2) {
    walkSprite = new Sprite(walkFrames[1]);
    walkSprite.anchor.set(0.5, 0.96);
    const scale = 54 / Math.max(1, walkFrames[1].height);
    walkSprite.scale.set(scale);
    walkSprite.tint = PROFESSION_TINT[profession];
    bodyGroup.addChild(walkSprite);

    // Animated profession tool held cleanly at hand when working!
    toolGraphic.position.set(10, -22);
    if (profession === 'woodcutter') {
      toolGraphic.rect(-1, -12, 2.5, 18).fill({ color: 0x6e4726 });
      toolGraphic.poly([1, -12, 7.5, -14, 7.5, -6, 1, -8]).fill({ color: 0xc2ccd6 });
    } else if (profession === 'miner') {
      toolGraphic.rect(-1, -12, 2.5, 18).fill({ color: 0x6e4726 });
      toolGraphic.poly([-6, -10, 7, -10, 5, -13, -4, -13]).fill({ color: 0x9aa6b0 });
    } else if (profession === 'farmer') {
      toolGraphic.rect(-1, -13, 2.2, 19).fill({ color: 0x7d532d });
      toolGraphic.rect(-1, -13, 6.5, 2.5).fill({ color: 0xa6b0b8 });
    } else {
      toolGraphic.rect(-1, -10, 2.5, 15).fill({ color: 0x6e4726 });
      toolGraphic.roundRect(-4, -12, 8, 4.5, 1).fill({ color: 0x6f7a85 });
    }
    toolGraphic.visible = false;
    bodyGroup.addChild(toolGraphic);
  } else {
    // Skeletal articulated fallback if textures haven't loaded
    leftLeg.position.set(-2.2, -13);
    const llG = new Graphics();
    llG.roundRect(-2.4, 0, 4.8, 9, 2).fill({ color: pal.pants });
    llG.roundRect(-2.6, 8, 5.8, 5, 2).fill({ color: 0x2e1f14 });
    leftLeg.addChild(llG);

    rightLeg.position.set(2.2, -13);
    const rlG = new Graphics();
    rlG.roundRect(-2.4, 0, 4.8, 9, 2).fill({ color: pal.pants });
    rlG.roundRect(-2.6, 8, 5.8, 5, 2).fill({ color: 0x2e1f14 });
    rightLeg.addChild(rlG);

    leftArm.position.set(-4.5, -26);
    const laG = new Graphics();
    laG.roundRect(-2, 0, 4, 10, 2).fill({ color: pal.tunic });
    laG.circle(0, 10.5, 2.2).fill({ color: 0xe8bc94 });
    leftArm.addChild(laG);

    const torso = new Graphics();
    torso.roundRect(-5.8, -28, 11.6, 16, 3.5).fill({ color: pal.tunic });
    torso.rect(-5.8, -17, 11.6, 2.6).fill({ color: 0x3b2616 });

    const head = new Graphics();
    head.circle(0, -33.5, 5.2).fill({ color: 0xebbf97 });
    head.arc(0, -35.5, 5.5, Math.PI, 0).fill({ color: pal.hat });

    rightArm.position.set(4.2, -26);
    const raG = new Graphics();
    raG.roundRect(-2, 0, 4, 10, 2).fill({ color: pal.tunic });
    raG.circle(0, 10.5, 2.2).fill({ color: 0xe8bc94 });
    rightArm.addChild(raG);

    bodyGroup.addChild(leftArm, leftLeg, rightLeg, torso, cloakGraphic, head, rightArm);
  }

  return {
    root,
    bodyGroup,
    walkSprite,
    walkFrames,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    toolGraphic,
    cloakGraphic,
    profession,
  };
}

/**
 * Animates real limb-by-limb walk frames (stride <-> passing) with zero static bouncing!
 */
export function updateVillagerAnimation(
  rig: ArticulatedVillager,
  mode: 'walk' | 'work' | 'idle',
  timeSec: number,
  facingDir: 1 | -1,
  season: Season,
) {
  rig.bodyGroup.scale.x = facingDir;

  if (rig.walkSprite && rig.walkFrames.length >= 2) {
    rig.walkSprite.tint = season === 'winter' ? 0xd9e8f5 : PROFESSION_TINT[rig.profession];
    if (mode === 'walk') {
      // Alternate real limb stride <-> passing frame synced to walk cadence (NO bouncing!)
      const frameIdx = Math.floor(timeSec * 5.8) % rig.walkFrames.length;
      rig.walkSprite.texture = rig.walkFrames[frameIdx];
      rig.bodyGroup.y = 0;
      rig.bodyGroup.rotation = 0.025 * facingDir;
      rig.toolGraphic.visible = false;
    } else if (mode === 'work') {
      // Planted working stance with swinging profession tool!
      rig.walkSprite.texture = rig.walkFrames[0];
      rig.bodyGroup.y = 0;
      const strike = Math.sin(timeSec * 7.2);
      rig.bodyGroup.rotation = (0.04 + Math.max(0, strike) * 0.08) * facingDir;
      rig.toolGraphic.visible = true;
      rig.toolGraphic.rotation = -0.9 + Math.max(0, strike) * 1.45;
    } else {
      // Calm standing pose
      rig.walkSprite.texture = rig.walkFrames[1];
      rig.bodyGroup.y = 0;
      rig.bodyGroup.rotation = 0;
      rig.toolGraphic.visible = false;
    }
    return;
  }

  // Fallback articulated limb animation
  if (mode === 'walk') {
    const cycle = timeSec * 9.5;
    const swing = Math.sin(cycle);
    rig.leftLeg.rotation = swing * 0.58;
    rig.rightLeg.rotation = -swing * 0.58;
    rig.leftArm.rotation = -swing * 0.45;
    rig.rightArm.rotation = swing * 0.42;
    rig.bodyGroup.y = 0;
    rig.bodyGroup.rotation = 0.04 * facingDir;
  } else {
    rig.leftLeg.rotation = 0;
    rig.rightLeg.rotation = 0;
    rig.leftArm.rotation = 0;
    rig.rightArm.rotation = 0;
    rig.bodyGroup.y = 0;
    rig.bodyGroup.rotation = 0;
  }
}
