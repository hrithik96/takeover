# Carom ball colour classifier

A small decision tree checks the colour of a proposed ball in the browser. The tree takes three RGB byte values and returns a class. It has no access to the filename, timestamp, coordinates, recordings or network. All inference runs locally.

| `globalThis.caromColor(r, g, b)` | Meaning |
| --- | --- |
| 0 | Background or uncertain colour |
| 1 | Yellow ball |
| 2 | White ball under the warm lights in this recording |
| 3 | Red ball |

Use a vote across the visible interior of a candidate. A single pixel can be a reflection, a spot or a shadow. Similar colours occur on clothing, hands and the wooden floor. Geometry and motion checks are still necessary.

## Source and annotation

The source is [Carom billiards](https://commons.wikimedia.org/wiki/File:Carom_billiards.webm) by billclub, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) ([original video](https://www.youtube.com/watch?v=q7lMPeZNWVY)). We decoded and cropped selected frames, labelled the balls and fitted a classifier. The author has no role in this evaluation. No user uploads were used.

`study2/annotations.json` contains 26 labelled frames and 78 balls. Each record gives a timestamp in seconds and three `[x, y, radius]` triples in yellow, white, red order, measured in pixels from the top left of the 1920 × 1080 source. The labels started as hand-marked centres and estimated radii on a grid. A local search maximised the colour change across each ball's edge. We visually inspected all 78 circles. Compression, motion blur and partial occlusion make these approximate annotations.

| Shot | Labelled time range in source | Frames | Use in the shipped model |
| --- | --- | ---: | --- |
| Opening | 1.5–7.1 s | 4 | Held out |
| Near cushion | 30.5–48.3 s | 9 | Training |
| Side approach | 50.5–63.5 s | 7 | Training |
| Far cushion | 67–79.1 s | 6 | Training |

The main example at 15–26 s is absent from both training and this evaluation. All four shots share the same recording and lighting. The opening shot is held out for the colour classifier only. The player and table detector were also inspected on footage from this source.

## Training

For each timestamp, FFmpeg decodes an 1100 × 680 crop starting at (400, 300). Each ball contributes pixels within 72% of its estimated radius. For balls partly hidden by the lower cushion, we exclude pixels more than one quarter radius below the centre. Other pixels are sampled on an 8-pixel grid more than 1.7 radii away from every labelled centre. This gives 253,923 background samples and 25,274 ball samples in the 22 training frames.

The tree chooses splits on red, green, blue and their three pairwise differences by reducing Gini impurity. Maximum depth is seven and each leaf needs 24 training samples. The training program emits plain JavaScript and checks that its outputs agree with the fitted tree on all 330,446 sampled pixels across the four shots.

## Results

On the opening shot, the most frequent predicted class inside each labelled region matched all **12 of 12** balls. The smallest fraction voting for the correct colour was 76.25%. This test supplies the centres and radii. It measures colour recognition and gives no score for finding balls, detecting a shot, physics accuracy or visual quality.

| Opening shot | Sampled pixels | Precision | Recall |
| --- | ---: | ---: | ---: |
| Background | 46,136 | 99.28% | 99.63% |
| Yellow | 1,686 | 97.70% | 98.40% |
| White | 1,687 | 92.21% | 81.39% |
| Red | 1,740 | 98.53% | 100.00% |

Of 1,687 labelled white pixels, the classifier sent 314 to background. It also called 115 background pixels white. Precision depends on the sampling grid and the relative frequency of background and ball pixels.

We also fitted three separate trees. Each used two training shots and was tested on the third, keeping all frames of a shot together. No fold used the opening shot.

| Held-out training shot | Correct region votes | Weakest correct vote | White pixel precision | White pixel recall |
| --- | ---: | ---: | ---: | ---: |
| Near cushion | 27/27 | 54.78% | 91.30% | 71.12% |
| Side approach | 21/21 | 82.49% | 75.82% | 92.80% |
| Far cushion | 18/18 | 85.20% | 96.25% | 88.35% |

The pixels within a frame and consecutive views of the same ball are correlated. This is a small feasibility test. Different cameras, cloth colours, ball sets and lighting need independent evaluation. The low white-ball precision for the side approach is especially relevant when a sleeve or hand enters the table.

## Reproduce

Use Node.js and FFmpeg on the command line. The recorded run used Node.js 24.14.1 and FFmpeg 8.1 on macOS. No npm packages are required. Place the original WebM from Wikimedia Commons at `carom.webm` next to `train.cjs` and keep the annotation file at `study2/annotations.json`. From that directory run

```sh
node train.cjs
```

Alternatively, pass the path to the original WebM and the path to the annotation JSON as the first and second arguments. The script checks the source digest, prints the cross-validation and held-out confusion matrices, and overwrites `model.js` beside the trainer. Differences in video decoding can affect fitted thresholds.

| File | SHA-256 from the recorded run |
| --- | --- |
| `carom.webm` | `4400a0b80abfb8fdde97d66adf6af7c891d57a2a11d0f73fea87d6a8e6dd9216` |
| `study2/annotations.json` | `2757f523e2ff3863e8bad632fded04ed6e2180266668c0c9815a327435d84c3e` |
| `model.js` | `f2814c212433a19430e6f0114fc6b2efecb998a468f34d7133f10ee54c131db8` |
