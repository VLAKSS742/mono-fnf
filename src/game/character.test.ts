import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CHARACTER_OVERRIDE,
  computeCharacterPlacement,
  isLikelyEnemyCharacter,
  parseCharacterFiles,
  parseSparrowXml,
  resolveAnimFrame,
  resolveCharacterFlipX,
} from './character';

const SAMPLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<TextureAtlas imagePath="bf.png">
  <SubTexture name="BF idle dance0000" x="0" y="0" width="100" height="200" frameX="-10" frameY="-5" frameWidth="120" frameHeight="210"/>
  <SubTexture name="BF idle dance0001" x="100" y="0" width="100" height="200" frameX="-10" frameY="-5" frameWidth="120" frameHeight="210"/>
  <SubTexture name="BF NOTE LEFT0000" x="200" y="0" width="110" height="190" frameX="-5" frameY="-12" frameWidth="120" frameHeight="210"/>
  <SubTexture name="BF NOTE UP0000" x="310" y="0" width="95" height="230" frameX="-8" frameY="-2" frameWidth="115" frameHeight="240"/>
</TextureAtlas>`;

const SAMPLE_JSON = JSON.stringify({
  image: 'characters/bf',
  scale: 1,
  flip_x: true,
  sing_duration: 4,
  animations: [
    { anim: 'idle', name: 'BF idle dance', fps: 24, loop: false, offsets: [-100, -200], indices: [] },
    { anim: 'singLEFT', name: 'BF NOTE LEFT', fps: 24, loop: false, offsets: [-90, -205], indices: [] },
    { anim: 'singUP', name: 'BF NOTE UP', fps: 24, loop: false, offsets: [-100, -180], indices: [] },
  ],
});

test('parseSparrowXml parses SubTexture coordinates and trim frame offsets', () => {
  const frames = parseSparrowXml(SAMPLE_XML);
  assert.equal(frames.length, 4);
  assert.equal(frames[0].frameX, -10);
  assert.equal(frames[0].frameWidth, 120);
  assert.equal(frames[0].frameHeight, 210);
});

test('parseCharacterFiles links Psych Engine JSON animations with XML frames', () => {
  const ch = parseCharacterFiles(SAMPLE_JSON, SAMPLE_XML, 'boyfriend');
  assert.equal(ch.flipX, true);
  assert.equal(ch.isEnemy, false);
  assert.equal(ch.animations.idle.frames.length, 2);
  assert.equal(ch.animations.singLEFT.frames.length, 1);
});

test('isLikelyEnemyCharacter detects enemy vs player skins properly', () => {
  assert.equal(isLikelyEnemyCharacter('boyfriend', true), false);
  assert.equal(isLikelyEnemyCharacter('bf-pixel', true), false);
  assert.equal(isLikelyEnemyCharacter('dad', false), true);
  assert.equal(isLikelyEnemyCharacter('whitty', false), true);
  assert.equal(isLikelyEnemyCharacter('custom_enemy', false), true);
  assert.equal(isLikelyEnemyCharacter('gf', false), false);
});

test('resolveCharacterFlipX auto-flips enemy skins and respects manual override', () => {
  const enemy = { flipX: false, isEnemy: true };
  const player = { flipX: true, isEnemy: false };

  assert.equal(resolveCharacterFlipX(enemy, null, true), true);
  assert.equal(resolveCharacterFlipX(enemy, null, false), false);
  assert.equal(resolveCharacterFlipX(enemy, { flipX: false }, true), false);
  assert.equal(resolveCharacterFlipX(player, null, true), true);
  assert.equal(resolveCharacterFlipX(player, { flipX: false }, true), false);
});

test('computeCharacterPlacement anchors on idle feet baseline and subtracts global idle offset', () => {
  const ch = parseCharacterFiles(SAMPLE_JSON, SAMPLE_XML, 'bf');
  const idlePlacement = computeCharacterPlacement({
    character: ch,
    frame: ch.animations.idle.frames[0],
    animDef: ch.animations.idle,
    viewWidth: 1280,
    viewHeight: 720,
    userScale: 1,
    userYPercent: 84,
    autoFlipEnemy: true,
    override: DEFAULT_CHARACTER_OVERRIDE,
  });

  // Huge global idle offset (-100, -200) must NOT shove anchorX off-center!
  assert.equal(idlePlacement.anchorX, 640);
  assert.ok(idlePlacement.anchorY > 590 && idlePlacement.anchorY < 620);
  assert.ok(idlePlacement.drawH > 200 && idlePlacement.drawH < 400);

  // Manual override moves anchor precisely
  const shifted = computeCharacterPlacement({
    character: ch,
    frame: ch.animations.idle.frames[0],
    animDef: ch.animations.idle,
    viewWidth: 1280,
    viewHeight: 720,
    userScale: 1,
    userYPercent: 84,
    autoFlipEnemy: true,
    override: { flipX: false, offsetX: 50, offsetY: -20, scale: 1 },
  });
  assert.equal(shifted.anchorX, 690);
  assert.equal(shifted.anchorY, idlePlacement.anchorY - 20);
  assert.equal(shifted.flipX, false);
});

test('resolveAnimFrame loops or clamps strictly by elapsed time', () => {
  const ch = parseCharacterFiles(SAMPLE_JSON, SAMPLE_XML, 'bf');
  const loopDef = { ...ch.animations.idle, loop: true, fps: 10 };
  assert.equal(resolveAnimFrame(loopDef, 0)?.name, 'BF idle dance0000');
  assert.equal(resolveAnimFrame(loopDef, 0.11)?.name, 'BF idle dance0001');
  assert.equal(resolveAnimFrame(loopDef, 0.21)?.name, 'BF idle dance0000');

  const onceDef = { ...ch.animations.idle, loop: false, fps: 10 };
  assert.equal(resolveAnimFrame(onceDef, 5.0)?.name, 'BF idle dance0001');
});

test('parseCharacterFiles rejects empty or broken inputs cleanly', () => {
  assert.throws(() => parseCharacterFiles('', SAMPLE_XML));
  assert.throws(() => parseCharacterFiles('{bad json', SAMPLE_XML));
  assert.throws(() => parseCharacterFiles(SAMPLE_JSON, '<Atlas></Atlas>'));
});
