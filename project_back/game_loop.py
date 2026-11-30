import random
from cryptography.hazmat.primitives import hashes

def lane_gen():
    options = {
        1: {"type": "service", "dir": 1, "speed": 1.2,
            "obstacles": [{"x": -5.0, "w": 2.0}, {"x": 2.0, "w": 2.0}]},

        2: {"type": "runway", "dir": -1, "speed": 3.0,
            "obstacles": [{"x": 0.0, "w": 4.0}]},

        3: {"type": "river", "dir": 1, "speed": 2.0,
            "obstacles": [{"x": -3.0, "w": 3.0}, {"x": 4.0, "w": 2.0}]},

        4: {"type": "service", "dir": -1, "speed": 1.8,
            "obstacles": [{"x": -8.0, "w": 2.0}, {"x": 0.0, "w": 3.0}, {"x": 6.0, "w": 2.0}]},

        5: {"type": "runway", "dir": 1, "speed": 2.5,
            "obstacles": [{"x": -6.0, "w": 3.0}, {"x": 3.0, "w": 3.0}]},

        6: {"type": "river", "dir": -1, "speed": 1.5,
            "obstacles": [{"x": -7.0, "w": 4.0}, {"x": 1.0, "w": 4.0}]},

        7: {"type": "service", "dir": 1, "speed": 0.8,
            "obstacles": [{"x": -2.0, "w": 2.0}, {"x": 5.0, "w": 2.0}]},

        8: {"type": "runway", "dir": -1, "speed": 4.0,
            "obstacles": [{"x": -8.0, "w": 2.0}, {"x": -2.0, "w": 2.0}, {"x": 5.0, "w": 2.0}]},

        9: {"type": "river", "dir": 1, "speed": 2.8,
            "obstacles": [{"x": -5.0, "w": 5.0}, {"x": 3.0, "w": 3.0}]},

        10: {"type": "service", "dir": -1, "speed": 1.0,
             "obstacles": [{"x": -6.0, "w": 3.0}, {"x": 2.0, "w": 2.0}]}}

    lane_limit = 24
    lanes = []

    for i in range(1, lane_limit + 1):
        lane_id = random.choice(list(options.keys()))
        lane = options[lane_id].copy()

        lane["row"] = i
        lanes.append(lane)

    return lanes



def seed_for(icao):
    digest = hashes.Hash(hashes.SHA256())
    digest.update(icao.encode("utf-8"))
    hashed_output = digest.finalize().hex()

    return hashed_output

