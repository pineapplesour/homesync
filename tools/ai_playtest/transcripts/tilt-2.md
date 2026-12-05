# AI first-timer transcript: tilt-2

Model: Claude Haiku 5.5. The model wrote its notes in Korean (machine language setting); kept as written.

**Model:** 먼저 보드를 봐야 어디서 시작할지 감을 잡을 수 있겠어요.

```
$ node tools/play_cli.mjs tilt-2 ""
```
```
Level tilt-2 (TILT level: every command slides everyone until a wall)
Moves so far (0): (none)
#########
#.......#
#....#..#
#.#..#..#
##..1.1##
#H.##...#
####...1#
#########
Possible yous left: 3
```

**Model:** 보드를 보니 가능한 나는 3명이고 H는 (5,1)에 있어요. H로 들어가려면 (5,2)에서 L로 밀어야 하고, (5,2)는 (4,2)에서 D로만 갈 수 있어요. 그래서 세 가능성을 모두 한 칸으로 합친 뒤 (4,2) → (5,2) → H 순서로 가는 계획을 세웠어요. 우선 R, D, R, U, L, U, L, D, L 순서를 한 번에 시험해 볼게요.

```
$ node tools/play_cli.mjs tilt-2 "RDRULULDL"
```
```
Level tilt-2 (TILT level: every command slides everyone until a wall)
Moves so far (9): RDRULULDL
#########
#.......#
#....#..#
#.#..#..#
##.....##
#@.##...#
####....#
#########
Possible yous left: 1  SOLVED: the only possible you is home.
```

**Model:** 첫 시도에 풀렸어요. 가능성 세 개를 (4,6)→(6,6)→(6,7)로 모아 한 칸으로 합치고, 그 뒤로 (5,7)→(5,5)→(4,5)→(4,2)→(5,2)→H 순서로 한 가능성만 이동시키는 방식이었어요.

RESULT: solved | final moves: 9 | what was confusing or fun: 벽에 막혀 합쳐지는 가능성들이 모든 명령에 같이 움직이는 점이 헷갈렸는데, H로 들어갈 수 있는 길이 (5,2)에서 L 하나뿐이라는 걸 찾는 과정이 재미있었어요.
