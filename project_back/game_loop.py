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


TRAFFIC_SPAN = 100.0

LANE_PROFILES = {
    "service": {
        "speeds": (1.5, 2.3),
        "widths": (1.6, 2.2, 2.8),
        "counts": (14, 17),
        "gaps": (2.4, 8.0),
    },
    "taxiway": {
        "speeds": (2.6, 3.4),
        "widths": (2.4, 3.2, 4.0),
        "counts": (9, 11),
        "gaps": (3.0, 9.0),
    },
    "runway": {
        "speeds": (3.8, 5.2),
        "widths": (3.6, 4.8, 6.0),
        "counts": (7, 8),
        "gaps": (3.5, 11.0),
    },
}

LANE_TYPE_CHOICES = [("service", 5), ("taxiway", 3), ("runway", 2)]


def lane_gen(seed):
    rng = random.Random(seed)

    row_limit = 48
    max_attempts = 100
    road_run_choices = [1, 2, 2, 3, 3, 3, 4, 4]
    safe_run_choices = [1, 1, 2, 2, 3, 3, 4]
    tile_width = 1 / 0.6
    tree_width = tile_width
    building_width = tile_width

    def split_gaps(space, count, minimum, maximum):
        gaps = [rng.uniform(minimum, maximum) for _ in range(count)]
        total = sum(gaps)

        if total > space:
            headroom = sum(gap - minimum for gap in gaps)

            if headroom > 0:
                gaps = [
                    gap - (total - space) * (gap - minimum) / headroom
                    for gap in gaps
                ]
        elif total < space:
            headroom = sum(maximum - gap for gap in gaps)

            if headroom > 0:
                gaps = [
                    gap + (space - total) * (maximum - gap) / headroom
                    for gap in gaps
                ]

        return gaps

    def make_traffic(profile):
        count = rng.randint(*profile["counts"])
        widths = [rng.choice(profile["widths"]) for _ in range(count)]
        gap_space = TRAFFIC_SPAN - sum(widths)
        gaps = split_gaps(gap_space, count, *profile["gaps"])

        cursor = -TRAFFIC_SPAN / 2
        obstacles = []

        for width, gap in zip(widths, gaps):
            obstacles.append({"x": round(cursor, 2), "w": width})
            cursor += width + gap

        return obstacles

    def make_road_lane(row):
        for attempt in range(max_attempts):
            lane_type = rng.choices(
                [choice[0] for choice in LANE_TYPE_CHOICES],
                weights=[choice[1] for choice in LANE_TYPE_CHOICES],
            )[0]
            profile = LANE_PROFILES[lane_type]

            lane = {
                "row": row,
                "type": lane_type,
                "dir": rng.choice([-1, 1]),
                "speed": round(rng.uniform(*profile["speeds"]), 1),
                "obstacles": make_traffic(profile),
            }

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
        for _ in range(rng.choice(road_run_choices)):
            if row >= row_limit - 1:
                break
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



GENERATOR_VERSION = "v5"

def seed_for(from_icao, to_icao):
    text = f"{from_icao.upper()}:{to_icao.upper()}:{GENERATOR_VERSION}"
    hashed_output = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return hashed_output

