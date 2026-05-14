# GPT Image 2 Art Prompts

These prompts are for generating art assets for FabClan, a browser-based asynchronous base-building strategy game.

Use one prompt per asset. Do not generate a full sprite sheet in one request.

Recommended output workflow:

1. Generate each asset on a flat `#00ff00` chroma-key background.
2. Remove the green background locally.
3. Export transparent PNG assets.
4. Replace files under:
   - `apps/web/public/assets/buildings/`
   - `apps/web/public/assets/troops/`
   - `apps/web/public/assets/ui/`

## Shared Style Block

Append or merge this block into every building and troop prompt:

```text
Create a single 45-degree isometric 2D tabletop game sprite for a browser-based asynchronous base-building strategy game.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready, medium detail, no photorealism.

Camera: fixed 45-degree isometric view, object centered, full object visible, no cropping.

Background: perfectly flat solid #00ff00 chroma-key background for background removal. No shadows on the background, no gradients, no texture, no floor plane.

Constraints: no text, no logo, no watermark, no UI, no characters unless requested, no background scenery. Keep generous padding around the object. Do not use #00ff00 anywhere in the object.
```

## Buildings

### Command Core 3x3

```text
Create a single 45-degree isometric 2D tabletop game sprite: a 3x3 Command Core building for a fantasy-tech base-building strategy game.

The building should read as the main base headquarters: sturdy square footprint, dark blue stone-and-metal walls, glowing cyan central crystal on the roof, reinforced corners, small antenna or beacon element, high importance silhouette.

Footprint: visually fits a 3x3 grid tile area. Base shape must be square and align cleanly to an isometric grid.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready.

Camera: fixed 45-degree isometric view, object centered, full object visible.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Cannon 2x2

```text
Create a single 45-degree isometric 2D tabletop game sprite: a 2x2 defensive cannon building.

The cannon should have a compact square stone-and-metal base, short rotating turret, thick barrel pointing diagonally up-right, dark iron metal, subtle blue-gray highlights, sturdy defensive silhouette.

Footprint: visually fits a 2x2 grid tile area. Base shape must be square and align cleanly to an isometric grid.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready.

Camera: fixed 45-degree isometric view, object centered, full object visible.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Gold Storage 2x2

```text
Create a single 45-degree isometric 2D tabletop game sprite: a 2x2 gold storage building.

The building should look like a reinforced square vault filled with gold: warm golden metal panels, thick bronze frame, visible stacked coins or glowing gold lid detail, compact and readable from game distance.

Footprint: visually fits a 2x2 grid tile area. Base shape must be square and align cleanly to an isometric grid.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready.

Camera: fixed 45-degree isometric view, object centered, full object visible.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Elixir Storage 2x2

```text
Create a single 45-degree isometric 2D tabletop game sprite: a 2x2 elixir storage building.

The building should be a reinforced square container with glowing purple liquid or crystal energy inside. Use violet glass, dark metal frame, magical glow details, compact readable silhouette.

Footprint: visually fits a 2x2 grid tile area. Base shape must be square and align cleanly to an isometric grid.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready.

Camera: fixed 45-degree isometric view, object centered, full object visible.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Generic Ruin

```text
Create a single 45-degree isometric 2D tabletop game sprite: a destroyed building ruin for a base-building strategy game.

The ruin should be a pile of broken stone blocks, bent metal plates, cracked foundation pieces, faint scorch marks, readable as a destroyed structure. It should work as a generic destroyed state for both 2x2 and 3x3 buildings.

Footprint: visually centered and compact, suitable for placement on an isometric grid.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready.

Camera: fixed 45-degree isometric view, object centered, full object visible.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

## Troops

### Grunt

```text
Create a single 45-degree isometric 2D tabletop game sprite: a small melee grunt unit for a fantasy-tech strategy game.

The unit should be readable at small size: compact body, simple armor, short sword or club, brave low-tier soldier silhouette, blue-gray and green accents. No exaggerated facial detail.

Style: polished stylized game sprite, pseudo-3D, clean readable shapes, crisp edges, soft ambient occlusion.

Camera: fixed 45-degree isometric view, full body visible, centered.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Archer

```text
Create a single 45-degree isometric 2D tabletop game sprite: a ranged archer unit for a fantasy-tech strategy game.

The unit should be readable at small size: slim silhouette, short cloak, bow held diagonally, light armor, purple and tan accents, calm ranged attacker pose.

Style: polished stylized game sprite, pseudo-3D, clean readable shapes, crisp edges, soft ambient occlusion.

Camera: fixed 45-degree isometric view, full body visible, centered.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Brute

```text
Create a single 45-degree isometric 2D tabletop game sprite: a heavy brute melee unit for a fantasy-tech strategy game.

The unit should be larger and tougher than the grunt: bulky silhouette, heavy shoulder armor, large hammer or club, strong tank-like posture, warm brown armor with steel accents.

Style: polished stylized game sprite, pseudo-3D, clean readable shapes, crisp edges, soft ambient occlusion.

Camera: fixed 45-degree isometric view, full body visible, centered.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

## UI Icons

### Gold

```text
Create a small UI icon for a browser strategy game: a pile of gold coins with one larger coin in front.

Style: polished stylized game UI icon, crisp edges, readable at 32px, warm gold colors, slight pseudo-3D shading.

Background: perfectly flat solid #00ff00 chroma-key background. No text, no watermark.
```

### Elixir

```text
Create a small UI icon for a browser strategy game: a glowing purple elixir droplet or crystal vial.

Style: polished stylized game UI icon, crisp edges, readable at 32px, violet glow, slight pseudo-3D shading.

Background: perfectly flat solid #00ff00 chroma-key background. No text, no watermark.
```

## Suggested Filenames

```text
core.png
cannon.png
gold-storage.png
elixir-storage.png
ruin.png
grunt.png
archer.png
brute.png
gold.png
elixir.png
```

## Expansion Set: Combat, Scene, and UI

Use the same chroma-key workflow for all sprites and icons except the map background and board tile, which should be exported as opaque PNGs.

### Scene Board Tile

```text
Create a single seamless square isometric board base tile for FabClan, a fantasy-tech browser base-building strategy game.

The tile should use cool gray-blue stone inlaid with subtle grass seams and faint cyan grid energy lines, suitable under buildings on an isometric battlefield.

Style: polished stylized fantasy-tech tabletop game art, hand-painted but UI-ready, clean readable shapes, medium detail, no photorealism.

Camera: fixed 45-degree isometric view, full diamond tile visible, centered, no cropping.

Background: the tile fills the image. No chroma key needed. No text, no logo, no watermark, no characters, no buildings.
```

### Map Background

```text
Create a full-screen background for FabClan, a fantasy-tech browser base-building strategy game.

The scene should be an expansive floating-island battlefield backdrop with distant misty mountains, soft clouds below, subtle ruins and cyan magical energy veins. Leave a calmer center area where an isometric grid can sit.

Style: polished stylized fantasy-tech, hand-painted, atmospheric but clear, no photorealism, no dark blur, no stock-photo look.

Camera: wide overhead-isometric view, landscape composition, usable as a game canvas background.

No text, no logo, no watermark, no characters, no UI panels.
```

### Map Decorations

```text
Create a single 45-degree isometric 2D tabletop game sprite: a compact fantasy-tech map decoration.

Variant A: glowing cyan crystal cluster embedded in stone fragments.
Variant B: mossy broken stone arch ruins with tiny cyan inlays.
Variant C: low blue-green shrub beside a small bronze-and-cyan lantern post.

Style: polished stylized fantasy-tech, pseudo-3D, crisp edges, hand-painted but UI-ready, medium detail, no photorealism.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### New Troops

```text
Create a single 45-degree isometric 2D tabletop game sprite for FabClan.

Variant A: Infantry, disciplined melee soldier with compact shield and short energy sword, blue-gray metal and muted teal cloth.
Variant B: Warlock, slim ranged spellcaster with hooded cloak, floating violet-cyan rune orb, staff or gauntlet focus.
Variant C: Golem, bulky stone-and-metal construct with glowing cyan core, massive arms, dark gray stone plates and bronze joints.
Variant D: Wyvern, small draconic flying unit with curved wings, sleek armored head, cyan chest gem, teal and slate scales with bronze armor accents.

Style: polished stylized game sprite, pseudo-3D, clean readable shapes, crisp edges, soft ambient occlusion, hand-painted but UI-ready, readable at small size.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### New Defensive Buildings

```text
Create a single 45-degree isometric 2D tabletop game sprite for a 2x2 defensive building in FabClan.

Variant A: Laser Tower, tall compact turret with reinforced square base, vertical cyan crystal emitter, metal focusing rings, high-tech defensive silhouette.
Variant B: Arrow Tower, reinforced square stone-and-metal watchtower with compact crossbow or energy bow turret, bronze braces and blue cloth banners.
Variant C: Catapult Emplacement, low reinforced stone platform with fantasy-tech catapult arm, glowing blue counterweight, stacked stones or energy shells, aimed diagonally up-right.

Footprint: visually fits a 2x2 isometric grid tile area; square base aligned cleanly to grid.

Style: polished stylized fantasy-tech, pseudo-3D, clean readable shapes, soft ambient occlusion, crisp edges, hand-painted but UI-ready.

Background: perfectly flat solid #00ff00 chroma-key background. No floor, no cast shadow, no text, no watermark.
```

### Combat Marker and UI Icons

```text
Create small polished fantasy-tech game UI assets for FabClan.

Variant A: troop death tombstone marker, compact stone grave marker with cracked base, tiny cyan rune, rubble pieces.
Variant B: Attack icon, crossed energy sword and arrow over a compact dark metal badge.
Variant C: Build icon, fantasy-tech hammer over a compact dark metal badge with tiny cyan blueprint line accents.
Variant D: Upgrade icon, upward cyan crystal arrow above a bronze gear on a compact dark metal badge.
Variant E: Deploy icon, small glowing rally flag planted on a tiny isometric tile on a compact dark metal badge.

Style: polished stylized fantasy-tech game UI icon, crisp edges, slight pseudo-3D shading, readable at 32px.

Background: perfectly flat solid #00ff00 chroma-key background. No text, no logo, no watermark.
```

## Expansion Filenames

```text
scene/board-tile.png
scene/map-bg.png
decorations/crystal-cluster.png
decorations/stone-arch.png
decorations/shrub-lantern.png
troops/infantry.png
troops/warlock.png
troops/golem.png
troops/wyvern.png
buildings/laser-tower.png
buildings/arrow-tower.png
buildings/catapult.png
effects/tombstone.png
ui/attack.png
ui/build.png
ui/upgrade.png
ui/deploy.png
```

## Chinese Wuxia and Battle Formation Reskin

Use this section when replacing FabClan art with the current ancient Chinese direction. Keep all unit, building, decoration, and icon sprites on flat `#00ff00` chroma-key background. Keep scene backgrounds and board tiles opaque.

### Shared Ancient Chinese Style Block

```text
Create a single polished stylized 2D game asset for a browser base-building strategy game.

Art direction: ancient Chinese wuxia and battlefield formation, inspired by fortified mountain passes, martial sect strongholds, Daoist talisman magic, lacquered wood, dark roof tiles, carved stone, bronze fittings, jade glow, cinnabar red banners, muted gold trim, weathered battlefield dust, heroic but readable.

Rendering: hand-painted pseudo-3D, clean readable silhouette, crisp edges, soft ambient occlusion, detailed enough for premium game art but clear at small size. No photorealism, no modern technology, no sci-fi UI panels.

Camera for sprites: fixed 45-degree isometric view, centered, full object visible, generous padding, no cropping.

Background for sprites: perfectly flat solid #00ff00 chroma-key background. No floor plane, no cast shadow on the background, no gradients, no texture. Do not use #00ff00 inside the object.

Constraints: no text, no logo, no watermark.
```

### Scene

```text
Map background: epic ancient Chinese wuxia battlefield above mountain cliffs, misty peaks, stone bridges, fortified passes, banners, temple ruins, clouds below, warm morning light, calmer center for an isometric board.

Board tile: square opaque isometric stone battlefield floor, ancient carved slabs, bronze seams, jade inlay nodes, cinnabar formation markings, worn moss, no buildings or characters.
```

### Buildings

```text
Command Hall: 3x3 main headquarters, fortified Chinese command hall with tiered dark-tile roof, red pillars, bronze braces, jade command beacon, important silhouette.
Fire Cannon: 2x2 defensive platform, ancient Chinese cannon on reinforced stone-and-wood base, bronze barrel aimed diagonally up-right, red banners.
Thunder Talisman Tower: 2x2 Daoist lightning defense tower, talisman banners, bronze ring emitter, jade-white magical glow, no sci-fi laser parts.
Arrow Watchtower: 2x2 wooden and stone arrow tower, dark roof, crossbow/archer deck, red banner strips.
Trebuchet Yard: 2x2 ancient siege platform with wooden trebuchet, rope, stones, bronze fittings.
Treasury: 2x2 guarded storehouse with gold sycee, bronze lock, lacquered red wood.
Elixir Pavilion: 2x2 alchemy storage pavilion, jade porcelain vessels, pale cyan elixir glow, Daoist charm details.
Ruin: destroyed ancient Chinese war camp structure, broken roof tiles, charred beams, cracked stone base, fallen red banner.
```

### Troops

```text
Shield Guard: armored ancient Chinese infantry soldier, round shield, dao sword or spear, red cloth accents, disciplined stance.
Daoist Adept: wuxia spellcaster, flowing robe, talisman papers, staff or hand seal, jade wind energy.
Stone Guardian: heavy puppet guardian inspired by terracotta warriors and guardian lions, carved stone armor, bronze joints.
Jiao Dragon: small flying Chinese dragon unit, serpentine body, fins, jade scales, battle harness, readable from game distance.
```

### Icons and Markers

```text
Gold: pile of gold sycee and round cash coins.
Elixir: jade porcelain gourd, medicine pills, pale cyan vapor.
Attack: crossed dao sword and spear on red lacquer badge.
Build: wooden mallet and bamboo blueprint scroll on carved badge.
Upgrade: rising jade arrow with bronze ritual ring on lacquer badge.
Deploy: red battle flag planted on a tactical stone map tile.
Tombstone: stone memorial tablet, broken spear, small offering bowl.
Decorations: jade spirit stone cluster, ruined stone gate arch, pine and lantern with war banner.
```
