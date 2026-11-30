from db_connect import fetch_info
from db_connect import fetch_info_airport
from db_connect import fetch_info_game

from flask import Flask, request
app = Flask(__name__)



@app.route('/api/airport/<icao>') 

def get_info_one(icao):
    
    result = fetch_info(icao)
        
    if result:
        row = result[0]
        return f"airport ICAO : {icao}   airport name: {row[3]} and it is located in {row[10]} {row[8]}"
       
    else:
        return f"Airport with ICAO '{icao}' not found.", 404
    

@app.route('/api/airport') 
def get_info_all():
    
    result = fetch_info_airport()
        
    if result:
        return result
       
    else:
        return 404
    
@app.route('/api/games')     
def fetch_info_game():
    
    result = fetch_info_game()
        
    if result:
        return result
       
    else:
        return 404    

# @app.route('/airport/<icao>') 
# def post_result(icao, player_name):
    
    


if __name__ == '__main__':
    app.run(use_reloader=True, host='127.0.0.1', port=5000)