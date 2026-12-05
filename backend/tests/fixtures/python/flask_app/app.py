import os
from flask import Flask, jsonify
from models import User
from views.users import user_bp

app = Flask(__name__)
