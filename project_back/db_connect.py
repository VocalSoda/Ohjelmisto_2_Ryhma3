import os
from dotenv import load_dotenv
import mysql.connector
import json

from game_loop import lane_gen 
from game_loop import seed_for

load_dotenv()

connection = mysql.connector.connect(
    host = os.getenv("HOST"),
    port = os.getenv("PORT"),
    database = os.getenv("DATABASE"),
    user = os.getenv("USER"),
    password = os.getenv("PASSWORD"),
    autocommit = True
)


def fetch_info(USER_ICAO):
    sql = f"SELECT * FROM airport WHERE ident = '{USER_ICAO}'"
    cursor = connection.cursor()
    cursor.execute(sql)
    result = cursor.fetchall()
   
    return result 



def fetch_info_airport():
    sql = f"SELECT * FROM airport"
    cursor = connection.cursor()
    cursor.execute(sql)
    result = cursor.fetchall()
   
    return result 



def fetch_info_game():
    sql = f"SELECT * FROM game1"
    cursor = connection.cursor()
    cursor.execute(sql)
    result = cursor.fetchall()
   
    return result 


def post_game_data(icao, player_name):
    
    seed = seed_for(icao)
    rows = 24
    lanes = lane_gen()

    sql = """
        INSERT INTO game1 (airport_code, player_name, seed, status, max_row)
        VALUES (%s, %s, %s, %s, %s)
    """

    cursor = connection.cursor()

    cursor.execute(sql, (icao, player_name, seed, "playing", rows))
    connection.commit()

    game_id = cursor.lastrowid

    cursor.close()

    result = {
        "game_id": game_id,
        "seed": seed,
        "rows": rows,
        "lanes": lanes
    }

    return result