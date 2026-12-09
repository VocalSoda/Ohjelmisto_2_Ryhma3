import random
import hashlib

def get_safe_intervals(lane, x_min=-10, x_max=10, player_width=1):
    half_width = player_width / 2

    left = x_min + half_width
    right = x_max - half_width

    if left >= right:
        raise ValueError("Invalid world boundaries or player width")

    blocked = []

    for obstacle in lane["obstacles"]:
        obs_left = obstacle["x"] - half_width
        obs_right = obstacle["x"] + obstacle["w"] + half_width

        if obs_right <= left or obs_left >= right:
            continue

        blocked.append((
            max(obs_left, left),
            min(obs_right, right)
        ))

    blocked.sort()

    safe = []
    current = left

    for obs_left, obs_right in blocked:
        if obs_left > current:
            safe.append((current, obs_left))

        current = max(current, obs_right)

    if current < right:
        safe.append((current, right))

    return safe


def lane_gen(seed):
    options = {
        1: {"type": "service", "dir": 1, "speed": 1.2,
            "obstacles": [{"x": -5.0, "w": 2.0}, {"x": 2.0, "w": 2.0}]},

        2: {"type": "runway", "dir": -1, "speed": 3.0,
            "obstacles": [{"x": 0.0, "w": 4.0}]},

        3: {"type": "taxiway", "dir": 1, "speed": 2.0,
            "obstacles": [{"x": -3.0, "w": 3.0}, {"x": 4.0, "w": 2.0}]},

        4: {"type": "service", "dir": -1, "speed": 1.8,
            "obstacles": [{"x": -8.0, "w": 2.0}, {"x": 0.0, "w": 3.0}, {"x": 6.0, "w": 2.0}]},

        5: {"type": "runway", "dir": 1, "speed": 2.5,
            "obstacles": [{"x": -6.0, "w": 3.0}, {"x": 3.0, "w": 3.0}]},

        6: {"type": "service", "dir": -1, "speed": 1.5,
            "obstacles": [{"x": -7.0, "w": 4.0}, {"x": 1.0, "w": 4.0}]},

        7: {"type": "service", "dir": 1, "speed": 0.8,
            "obstacles": [{"x": -2.0, "w": 2.0}, {"x": 5.0, "w": 2.0}]},

        8: {"type": "runway", "dir": -1, "speed": 4.0,
            "obstacles": [{"x": -8.0, "w": 2.0}, {"x": -2.0, "w": 2.0}, {"x": 5.0, "w": 2.0}]},

        9: {"type": "taxiway", "dir": 1, "speed": 2.8,
            "obstacles": [{"x": -5.0, "w": 5.0}, {"x": 3.0, "w": 3.0}]},

        10: {"type": "service", "dir": -1, "speed": 1.0,
             "obstacles": [{"x": -6.0, "w": 3.0}, {"x": 2.0, "w": 2.0}]}
    }

    rng = random.Random(seed)

    row_limit = 48
    max_attempts = 100
    safe_run_choices = [1, 2, 3, 4, 4, 4, 5, 5, 6, 6]
    tile_width = 1 / 0.6
    tree_width = tile_width
    building_width = tile_width

    def make_road_lane(row):
        for attempt in range(max_attempts):
            lane_id = rng.choice(list(options.keys()))

            lane = {
                **options[lane_id],
                "obstacles": [obs.copy() for obs in options[lane_id]["obstacles"]]
            }

            lane["row"] = row

            safe_intervals = get_safe_intervals(lane)

            if safe_intervals:
                lane["safe_intervals"] = safe_intervals
                return lane

        raise RuntimeError(
            f"Could not generate a passable lane for row {row}"
        )

    building_cycle = 0

    def make_safe_lane(row):
        nonlocal building_cycle

        for attempt in range(max_attempts):
            blockers = []

            for _ in range(rng.randint(2, 4)):
                kind = rng.choices(
                    ["tree", "building1", "building2"],
                    weights=[8, 1, 1],
                )[0]

                if kind != "tree":
                    kind = "building1" if building_cycle % 2 == 0 else "building2"
                    building_cycle += 1
                elif rng.random() < 5 / 9:
                    # Keep the buildings, but make trees another third sparser.
                    continue

                width = tree_width if kind == "tree" else building_width

                for _ in range(20):
                    cell = rng.randint(-6, 6)
                    # Snap each blocker to a player cell so it fills exactly
                    # the tile a player would stand on.
                    x = cell * tile_width - width / 2

                    if x < -10 or x + width > 10:
                        continue

                    if all(
                        x + width + 0.6 <= blocker["x"]
                        or x >= blocker["x"] + blocker["w"] + 0.6
                        for blocker in blockers
                    ):
                        blockers.append({
                            "x": round(x, 2),
                            "w": width,
                            "kind": kind,
                        })
                        break

            safe_intervals = get_safe_intervals({"obstacles": blockers})

            if safe_intervals:
                return {
                    "row": row,
                    "type": "safe",
                    "dir": 0,
                    "speed": 0,
                    "obstacles": [],
                    "blockers": blockers,
                    "safe_intervals": safe_intervals,
                }

        return {
            "row": row,
            "type": "safe",
            "dir": 0,
            "speed": 0,
            "obstacles": [],
            "blockers": [],
            "safe_intervals": get_safe_intervals({"obstacles": []}),
        }

    lanes = []
    row = 1

    for _ in range(rng.choice([1, 2, 3])):
        if row >= row_limit - 1:
            break
        lanes.append(make_safe_lane(row))
        row += 1

    while row < row_limit - 1:
        lanes.append(make_road_lane(row))
        row += 1

        if row >= row_limit - 1:
            break

        for _ in range(rng.choice(safe_run_choices)):
            if row >= row_limit - 1:
                break
            lanes.append(make_safe_lane(row))
            row += 1

    # Reserve the player's starting column from start to goal.
    path_cell = 0
    path_x = path_cell / 0.6

    for lane in lanes:
        if lane["type"] != "safe":
            continue

        lane["blockers"] = [
            blocker
            for blocker in lane["blockers"]
            if not (
                path_x + 0.5 >= blocker["x"]
                and path_x - 0.5 <= blocker["x"] + blocker["w"]
            )
        ]
        lane["safe_intervals"] = get_safe_intervals({"obstacles": lane["blockers"]})

    # Make sure no walkable cell is completely boxed in by trees/buildings.
    safe_by_row = {lane["row"]: lane for lane in lanes if lane["type"] == "safe"}
    player_xs = [x / 0.6 for x in range(-5, 6)]
    player_half = 0.5

    def cell_blocked(row_index, cell_x):
        lane = safe_by_row.get(row_index)

        if not lane:
            return False

        return any(
            cell_x + player_half >= blocker["x"]
            and cell_x - player_half <= blocker["x"] + blocker["w"]
            for blocker in lane["blockers"]
        )

    def remove_blocker(row_index, cell_x):
        lane = safe_by_row.get(row_index)

        if not lane:
            return False

        for index, blocker in enumerate(lane["blockers"]):
            if (
                cell_x + player_half >= blocker["x"]
                and cell_x - player_half <= blocker["x"] + blocker["w"]
            ):
                lane["blockers"].pop(index)
                lane["safe_intervals"] = get_safe_intervals({"obstacles": lane["blockers"]})
                return True

        return False

    for _ in range(200):
        changed = False

        for row_index in range(row_limit):
            for x_index, cell_x in enumerate(player_xs):
                if cell_blocked(row_index, cell_x):
                    continue

                neighbours = []

                if row_index > 0:
                    neighbours.append((row_index - 1, x_index))
                if row_index < row_limit - 1:
                    neighbours.append((row_index + 1, x_index))
                if x_index > 0:
                    neighbours.append((row_index, x_index - 1))
                if x_index < len(player_xs) - 1:
                    neighbours.append((row_index, x_index + 1))

                if all(
                    cell_blocked(neighbour_row, player_xs[neighbour_x])
                    for neighbour_row, neighbour_x in neighbours
                ):
                    for neighbour_row, neighbour_x in neighbours:
                        if remove_blocker(neighbour_row, player_xs[neighbour_x]):
                            changed = True
                            break

        if not changed:
            break

    return lanes



GENERATOR_VERSION = "v4"

def seed_for(from_icao, to_icao):
    text = f"{from_icao.upper()}:{to_icao.upper()}:{GENERATOR_VERSION}"
    hashed_output = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return hashed_output

