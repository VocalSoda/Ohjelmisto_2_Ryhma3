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



def airport_exists(icao):
    cursor = connection.cursor()

    cursor.execute(
        "SELECT 1 FROM airport WHERE ident = %s LIMIT 1",
        (icao,)
    )

    result = cursor.fetchone()
    cursor.close()

    return result is not None



def fetch_info_airport():
    sql = f"SELECT * FROM airport"
    cursor = connection.cursor()
    cursor.execute(sql)
    result = cursor.fetchall()
   
    return result 



def fetch_random_airport():

    sql = """
        SELECT ident, name
        FROM airport
        WHERE type = 'large_airport'
          AND ident REGEXP '^[A-Z]{4}$'
        ORDER BY RAND()
        LIMIT 1
    """

    cursor = connection.cursor()
    cursor.execute(sql)
    result = cursor.fetchone()
    cursor.close()

    if result is None:
        return None

    return {
        "icao": result[0],
        "name": result[1],
    }

def fetch_airport_list():
    sql = """
        SELECT ident, name, municipality, iso_country
        FROM airport
        WHERE ident REGEXP '^[A-Z]{4}$'
        ORDER BY iso_country, name
    """
    cursor = connection.cursor()
    cursor.execute(sql)
    rows = cursor.fetchall()
    cursor.close()

    return [
        {
            "icao": row[0],
            "name": row[1],
            "city": row[2],
            "country_code": row[3],
        }
        for row in rows
    ]

def fetch_info_game():
    sql = f"SELECT * FROM game1"
    cursor = connection.cursor()
    cursor.execute(sql)
    result = cursor.fetchall()
   
    return result 


def post_game_data(from_icao, to_icao, player_name):
    
    seed = seed_for(from_icao, to_icao)
    lanes = lane_gen(seed)
    rows = max((lane["row"] for lane in lanes), default=0) + 2

    sql = """
    INSERT INTO game1
    (origin_code, airport_code, player_name, seed, status, max_row, lanes)
    VALUES (%s, %s, %s, %s, %s, %s, %s)
"""

    cursor = connection.cursor()

    cursor.execute(sql, (
        from_icao,
        to_icao,
        player_name,
        seed,
        "playing",
        0,
        json.dumps(lanes)
    ))

    connection.commit()
    game_id = cursor.lastrowid
    cursor.close()

    result = {
        "game_id": game_id,
        "origin_code": from_icao,
        "airport_code": to_icao,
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
            SELECT game_id, player_name, airport_code, origin_code, status,
                   score, current_row, max_row, lanes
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

        lanes = game["lanes"]

        if isinstance(lanes, bytes):
            lanes = lanes.decode("utf-8")

        if isinstance(lanes, str):
            lanes = json.loads(lanes)

        rows = max((lane["row"] for lane in lanes), default=0) + 2
        max_row = game["max_row"] or 0

        if not all(isinstance(value, (int, float)) for value in (row, hops, seconds)):
            connection.rollback()
            return None

        if row < 0 or row >= rows or hops < max_row or seconds < 0:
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
                max_row = GREATEST(max_row, %s),
                status = 'finished'
            WHERE game_id = %s
        """, (row, hops, seconds, battery_left, score, row, game_id))

        cursor.execute("""
            SELECT MAX(score) AS best_score
            FROM game1
            WHERE player_name = %s
              AND origin_code = %s
              AND airport_code = %s
        """, (game["player_name"], game["origin_code"], game["airport_code"]))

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
                max_row, current_row, hops, seconds, battery, score, lanes,
                origin_code
            FROM game1
            WHERE game_id = %s
        """

    cursor = connection.cursor()

    cursor.execute(sql, (game_id,))
    game = cursor.fetchone()

    cursor.close()

    if game is None:
        return None

    lanes = game[11]

    if isinstance(lanes, bytes):
        lanes = lanes.decode("utf-8")

    if isinstance(lanes, str):
        lanes = json.loads(lanes)

    rows = max((lane["row"] for lane in lanes), default=0) + 2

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
        "rows": rows,
        "lanes" : lanes,
        "origin_code": game[12]
    }

    return result    