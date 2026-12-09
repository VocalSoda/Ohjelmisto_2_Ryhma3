import json
import os
import re
from db_connect import airport_exists, fetch_airport_list
from flask import Flask, jsonify, request, send_from_directory

from db_connect import fetch_info as fetch_data
from db_connect import fetch_info_airport as fetch_airports
from db_connect import fetch_random_airport
from db_connect import fetch_info_game as get_games
from db_connect import post_game_data
from db_connect import post_progress as progress_update
from db_connect import finish_game
from db_connect import get_game

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, "..", "frontend")

app = Flask(
    __name__,
    static_folder=os.path.join(FRONTEND_DIR, "dist"),
    static_url_path="",
)


@app.route("/")
def index():

    return app.send_static_file("index.html")


@app.route("/models/<path:filename>")
def models(filename):

    return send_from_directory(os.path.join(FRONTEND_DIR, "models"), filename)


@app.route('/api/airport/<icao>', methods=['GET']) 
def get_info_one(icao):
    
    result = fetch_data(icao)
        
    if result:
        
        return jsonify(result)
        
       
    else:
        return f"Airport with ICAO '{icao}' not found.", 404
    

@app.route('/api/airport', methods=['GET']) 
def get_info_all():
    
    result = fetch_airports()
        
    if result:
        return jsonify(result)
       
    else:
        return jsonify({"error": "Not found"}), 404 

@app.route('/api/airport/random', methods=['GET'])
def get_info_random():

    result = fetch_random_airport()

    if result:
        return jsonify(result)

    return jsonify({"error": "Not found"}), 404

    
@app.route('/api/games', methods=['GET'])
def fetch_info_game():

    result = get_games()

    if result:
        return jsonify(result), 200

    else:
        return jsonify({"error": "No games found"}), 404 


ICAO_PATTERN = re.compile(r"^[A-Za-z]{4}$")


@app.route('/api/games', methods=['POST'])

def post_result():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Request body must be a JSON object"}), 400

    from_icao = data.get("from_icao")
    to_icao = data.get("to_icao")
    player_name = data.get("player_name")

    if not isinstance(from_icao, str) or not ICAO_PATTERN.fullmatch(from_icao.strip()):
        return jsonify({"error": "from_icao must be a 4-letter ICAO code"}), 400

    if not isinstance(to_icao, str) or not ICAO_PATTERN.fullmatch(to_icao.strip()):
        return jsonify({"error": "to_icao must be a 4-letter ICAO code"}), 400

    from_icao = from_icao.strip().upper()
    to_icao = to_icao.strip().upper()

    if from_icao == to_icao:
        return jsonify({"error": "Departure and destination must be different"}), 400

    if not isinstance(player_name, str) or not player_name.strip():
        player_name = "Player"
    else:
        player_name = player_name.strip()

    for code in (from_icao, to_icao):
        if not airport_exists(code):
            return jsonify({"error": f"Airport with ICAO '{code}' not found"}), 404

    result = post_game_data(from_icao, to_icao, player_name)
    result = jsonify(result)

    return result
    
@app.route('/api/games/<int:game_id>/progress', methods=['POST'])
def post_progress(game_id):

    data = request.get_json()

    row = data.get("row")
    hops = data.get("hops")
    battery = data.get("battery")

    ok = progress_update(game_id, row, hops, battery)
    
    return jsonify({"ok": ok})   



@app.route('/api/games/<int:game_id>/finish', methods=['POST'])

def post_finish(game_id):

    data = request.get_json()

    row = data.get("row")
    hops = data.get("hops")
    seconds = data.get("seconds")
    battery_left = data.get("battery_left")

    result = finish_game(game_id, row, hops, seconds, battery_left)

    return jsonify(result)


@app.route('/api/games/<int:game_id>', methods=['GET'])
def get_result(game_id):

    result = get_game(game_id)

    if result is None:
        return jsonify({"error": "Game not found"}), 404

    return jsonify(result)

@app.route('/api/airports', methods=['GET'])
def get_airport_list():
    return jsonify(fetch_airport_list())

if __name__ == '__main__':
    app.run(use_reloader=True, host='127.0.0.1', port=5000)