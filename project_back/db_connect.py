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
    rows = 0
    lanes = lane_gen(seed)

    sql = """
    INSERT INTO game1
    (airport_code, player_name, seed, status, max_row, lanes)
    VALUES (%s, %s, %s, %s, %s, %s)
"""

    cursor = connection.cursor()

    cursor.execute(sql, (
        icao,
        player_name,
        seed,
        "playing",
        rows,
        json.dumps(lanes)
    ))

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


def post_progress(game_id, row, hops, battery):

    cursor = connection.cursor()

    sql = """
        UPDATE game1
        SET
            current_row = %s,
            hops = %s,
            battery = %s,
            max_row = GREATEST(max_row, %s)
        WHERE game_id = %s
          AND status = 'playing'
          AND (current_row IS NULL OR current_row <= %s)
    """

    cursor.execute(sql, (
        row,
        hops,
        battery,
        row,
        game_id,
        row
    ))

    connection.commit()

    updated = cursor.rowcount

    cursor.close()

    return updated > 0


def finish_game(game_id, row, hops, seconds, battery_left):
    
    cursor = connection.cursor(dictionary=True)

    try:
        connection.start_transaction()

        cursor.execute("""
            SELECT game_id, player_name, airport_code, status,
                   score, current_row
            FROM game1
            WHERE game_id = %s
            FOR UPDATE
        """, (game_id,))

        game = cursor.fetchone()

        if game is None:
            connection.rollback()
            return None

        if game["status"] == "finished":
            connection.commit()

            cursor.execute("""
                SELECT MAX(score) AS best_score
                FROM game1
                WHERE player_name = %s
                  AND airport_code = %s
            """, (game["player_name"], game["airport_code"]))

            best_score = cursor.fetchone()["best_score"]

            return {
                "score": game["score"],
                "status": "finished",
                "best_score": best_score
            }

        if game["status"] != "playing":
            connection.rollback()
            return None

        score = row * 100 - hops * 10 - seconds

        cursor.execute("""
            UPDATE game1
            SET current_row = %s,
                hops = %s,
                seconds = %s,
                battery = %s,
                score = %s,
                status = 'finished'
            WHERE game_id = %s
        """, (row, hops, seconds, battery_left, score, game_id))

        cursor.execute("""
            SELECT MAX(score) AS best_score
            FROM game1
            WHERE player_name = %s
              AND airport_code = %s
        """, (game["player_name"], game["airport_code"]))

        best_score = cursor.fetchone()["best_score"]

        connection.commit()

        return {
            "score": score,
            "status": "finished",
            "best_score": best_score
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()

    
    
def get_game(game_id):

    sql = """
            SELECT game_id, airport_code, player_name, seed, status,
                max_row, current_row, hops, seconds, battery, score, lanes
            FROM game1
            WHERE game_id = %s
        """

    cursor = connection.cursor()

    cursor.execute(sql, (game_id,))
    game = cursor.fetchone()

    cursor.close()

    lanes = game[11]

    if isinstance(lanes, bytes):
        lanes = lanes.decode("utf-8")

    if isinstance(lanes, str):
        lanes = json.loads(lanes)

    if game is None:
        return None

    result = {
        "game_id": game[0],
        "airport_code": game[1],
        "player_name": game[2],
        "seed": game[3],
        "status": game[4],
        "max_row": game[5],
        "current_row": game[6],
        "hops": game[7],
        "seconds": game[8],
        "battery": game[9],
        "score": game[10],
        "lanes" : lanes
    }

    return result    