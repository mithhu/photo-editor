# How the Vivid filters were matched

Vivid, Vivid Warm and Vivid Cool are meant to look like the filters of the same name in Apple Photos. PhotosAI is not made by or connected to Apple. The filters were measured, not copied from Apple's files.

## Method

1. A chart with 35,937 colours (33 steps of red, green and blue, in random order) went through each filter in Apple Photos on macOS 27, at strength 100.
2. A second, mostly dark chart with another order went through Vivid. The 4,985 colours in both charts came out the same, to within 0.6 out of 255 on average. So the filter does not adapt to the photo, and a colour table can reproduce it.
3. The results were converted from Display P3 to sRGB and stored in `src/data/vividLooks.ts`.

## Result

The charts were then exported from PhotosAI with the same filters and compared with Apple's result in sRGB. Differences are the largest of the three channels, out of 255.

| Filter | Average | 99% of colours below |
|---|---|---|
| Vivid | 0.7 | 2.1 |
| Vivid Warm | 0.6 | 2.0 |
| Vivid Cool | 0.6 | 1.6 |
| Vivid, second chart (31,879 colours not in the table) | 1.4 | 4.4 |

## Known differences

- **Very strong colours.** Apple saves in Display P3, which holds stronger reds and greens than sRGB. PhotosAI works in sRGB, so those colours are a little weaker. Soft colours are not affected (average difference 0.6 ΔE); the strongest are (7.2 ΔE).
- **iPhones were not measured.** The filter came from a Mac. An iPhone 14 or 15 Pro should give the same colours, but that has not been checked.
- Only strength 100 was measured. Lower strengths blend the photo and the result evenly.
