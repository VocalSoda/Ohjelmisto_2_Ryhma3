from db_connect import fetch_info as fetch_data
from db_connect import fetch_info_airport as fetch_airports
from db_connect import fetch_info_game as get_games
from db_connect import post_game_data
from db_connect import post_progress as progress_update
from db_connect import finish_game
from db_connect import get_game

from flask import jsonify

from flask import Flask, request
app = Flask(
    __name__,
    static_folder="../frontend/dist",
    static_url_path=""
)

import json 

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
    
@app.route('/api/games', methods=['GET'])
def fetch_info_game():

    result = get_games()

    if result:
        return jsonify(result), 200

    else:
        return jsonify({"error": "No games found"}), 404 


@app.route('/api/games', methods=['POST'])

def post_result():

    data = request.get_json()

    icao = data.get("icao")
    player_name = data.get("player_name")

    result = post_game_data(icao, player_name)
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



if __name__ == '__main__':
    app.run(use_reloader=True, host='127.0.0.1', port=5000)