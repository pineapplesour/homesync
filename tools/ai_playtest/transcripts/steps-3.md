# AI first-timer transcript: steps-3

Model: Claude Haiku 5.5. The model wrote its notes in Korean (machine language setting); kept as written.

**Model:** 보드를 먼저 확인하겠습니다. 가능한 나(possible you)가 어디에 있는지 보려고 합니다.

```
$ node tools/play_cli.mjs steps-3 ""
```
```
Level steps-3 "Opposite ends"
Level text: A wall stops one possibility while the other keeps walking. Use the walls to let one catch up.
Moves so far (0): (none)
#######
#1...1#
#.#.#.#
#..H..#
#######
Possible yous left: 2
```

**Model:** 가능성 두 개가 (1,1)과 (1,5)에 있고, 홈은 (3,3)입니다. 1행에서 L을 네 번 보내면 왼쪽 벽 때문에 한쪽은 제자리에 있고 다른 쪽이 따라와 합쳐질 것 같습니다. 그 뒤 D, D, R, R로 홈까지 가 보겠습니다.

```
$ node tools/play_cli.mjs steps-3 "LLLLDDRR"
```
```
Level steps-3 "Opposite ends"
Level text: A wall stops one possibility while the other keeps walking. Use the walls to let one catch up.
Moves so far (8): LLLLDDRR
#######
#.....#
#.#.#.#
#..@..#
#######
Possible yous left: 1  SOLVED: the only possible you is home.
```

**Model:** 첫 시도에서 풀렸습니다. 왼쪽 벽이 한쪽 가능성을 붙잡는 동안 다른 쪽이 따라와 (1,1)에서 합쳐졌고, 거기서 아래로 내려가 오른쪽으로 가니 홈에 도달했습니다. 시도는 1번만 사용했습니다.

RESULT: solved | final moves: 8 | what was confusing or fun: 두 가능성이 같은 방향으로만 움직이는데 벽에 막히는 쪽이 따라잡히는 원리를 알아내는 게 재미있었습니다.
