import sys
try:
    import ujson as json
except ImportError:
    import json

from typing import TYPE_CHECKING
if TYPE_CHECKING:
    import heavy_typing_module

from math import *

import importlib
mod1 = importlib.import_module("os.path")
var_name = "sys"
mod2 = importlib.import_module(var_name)
mod3 = __import__("json")
