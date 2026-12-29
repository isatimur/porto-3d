# Credits for the Douro bridge models (session 007)

The bridge builders in `src/models/porto/ponte-*.js` are drawn from published
dimensions (`data/dimensions.json` cites each number) and checked against
reference photographs. The photographs were looked at only; none is shipped
in the app. Free licences, from Wikimedia Commons:

| Bridge | File | Author | Licence |
| --- | --- | --- | --- |
| Luís I | `Puente de Don Luis I, Oporto, Portugal, 2019-06-02, DD 29-31 HDR.jpg` | Diego Delso | CC BY-SA 4.0 |
| Luís I | `Dom Luís I Bridge over the river Douro, Porto, Portugal, April 2023 (52796953611).jpg` | Sergei Gussev | CC BY 2.0 |
| Arrábida | `Arrabida bridge (51657274724).jpg` | Ted Moravec | CC0 |
| Arrábida | `Ponte da Arrábida (10003558635).jpg` | Edgar Jiménez | CC BY-SA 2.0 |

Text sources for dimensions: pt.wikipedia (Ponte de D. Maria Pia, Ponte de
S. João, Ponte Infante D. Henrique, Ponte do Freixo, Ponte da Arrábida),
en.wikipedia (Dom Luís I Bridge, Arrábida Bridge, Freixo Bridge, Ponte de São
João), Wikidata, OpenStreetMap (ODbL) for the corridors. The shipped photos
of each bridge keep their credits in `data/landmarks.json` (`image_credit`).

# Credits for the LiDAR ground

The ground around the Luís I bridge is from the LiDAR terrain model (MDT, 50 cm)
of the Direção-Geral do Território, licence CC BY 4.0, changed: resampled to
12 m, bridges removed. "Informação geográfica cedida pela Direção-Geral do
Território". Details: `data/terrain-notes.md`.

# Credits for the Ribeira street page (porto-047)

Everything in `public/street/tex`, `public/street/models` and
`public/street/sky.hdr` is from Poly Haven (polyhaven.com), licence CC0,
resized and simplified by `scripts/fetch-street-assets.mjs`:

- Textures: `medieval_blocks_03`, `large_grey_tiles`, `granite_tile_03`,
  `square_cobblestone`, `clay_roof_tiles_02`, `roof_slates_03`,
  `painted_plaster_wall`, `box_profile_metal_sheet`, `weathered_planks`,
  `rough_linen`
- Models: `outdoor_table_chair_set_01`, `plastic_monobloc_chair_01`,
  `street_lamp_02`, `potted_plant_01`, `wine_barrel_01`,
  `standing_chalkboard_01`, `lifebuoy`
- Sky: `kloofendal_48d_partly_cloudy_puresky`

The houses, trees, river and streets in `public/street/ribeira.json` come from
OpenStreetMap (ODbL). The ground and the house heights come from the DGT LiDAR
models (MDT and MDS, 50 cm, CC BY 4.0), changed: resampled and averaged.
House colours and balconies follow Diego Delso's photographs, looked at only,
none shipped: Wikimedia Commons, `Cais da Ribeira, Oporto, Portugal,
2012-05-09, DD 03, 06, 07, 08, 09, 19, 20, 21, 28.JPG`, CC BY-SA 3.0.

# Credits for the walk mode characters (porto-031)

The walker (`assets/characters/3d/heroi.glb`, with `heroi-idle.glb` and
`heroi-run.glb`) and the eight passers-by
(`assets/characters/3d/crowd/passante-1.glb` to `passante-8.glb`) are
fictional characters. The site's owner made them with Higgsfield for
braga-3d; they come over unchanged from there. They show no real person.
