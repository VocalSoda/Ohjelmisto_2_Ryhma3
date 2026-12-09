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

    lane_limit = 24
    lanes = []
    row = 1

    max_attempts = 100

    for i in range(1, lane_limit + 1):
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
                lanes.append(lane)
                break

        else:
            raise RuntimeError(
                f"Could not generate a passable lane for row {row}"
            )

        row += 1

        if i % 6 == 0 and i < lane_limit:
            row += 1

    return lanes



GENERATOR_VERSION = "v2"

def seed_for(from_icao, to_icao):
    text = f"{from_icao.upper()}:{to_icao.upper()}:{GENERATOR_VERSION}"
    hashed_output = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return hashed_output

