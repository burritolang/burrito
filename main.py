from lexer import tokenize
from parser import parse
from diagnostics.errors import Error, error_formatter
from pathlib import Path
from evaluator import evaluate_program
import sys

program_path = Path(__file__).resolve().parent / "source.brt"
source = program_path.read_text(encoding="utf-8")

try:
    tokens = tokenize(source)
    tree = parse(tokens, source)
    environment = evaluate_program(tree, source, str(program_path))
except Error as error:
    print(error_formatter(error, file_path=str(program_path)))
    sys.exit(error.exit_code)