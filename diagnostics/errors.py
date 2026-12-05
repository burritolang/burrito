# Code format: {TPYE (E, W)}{EXIT_CODE (1 - 5)}{ERROR_NUMBER OR WARNING_NUMBER}
# Lexical Errors: E1000 – E1999
# Parser Errors: E2000 – E2999
# Runtime Errors: E3000 – E3999
# Type Errors: E4000 – E4999
# Module and Import Errors: E5000 – E5999
# General Errors: E9000 - E9999
# Warnings: W1000 – W1999
from timeit import default_timer

class Error(Exception):
    exit_code = 9
    error_number = 1
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details)
        self.details = details
        self.source = source
        self.position = position

# Lexical Errors: E1000 – E1999
class LexicalError(Error):
    exit_code = 1
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E1001 - UnexpectedCharacterError
class UnexpectedCharacterError(LexicalError):
    error_number = 1
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# Parser Errors: E2000 – E2999
class ParseError(Error):
    exit_code = 2
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E2001 - MissingNewlineError
class MissingNewlineError(ParseError):
    error_number = 1
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E2002 - MissingArgumentError
class MissingArgumentError(ParseError):
    error_number = 2

    def __init__(self, details: str, source: str, position: int, function: str):
        super().__init__(details, source, position)
        self.function = function

# Runtime Errors: E3000 – E3999
class RuntimeError(Error):
    exit_code = 3
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E3001 - UndefinedIdentifierError
class UndefinedIdentifierError(RuntimeError):
    error_number = 1
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E3002 - DivisionByZeroError
class DivisionByZeroError(RuntimeError):
    error_number = 2
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E3003 - ParameterError
class ParameterError(RuntimeError):
    error_number = 3
    def __init__ (self, details: str, source: str, position: int, function: str, allowed: str):
        super().__init__(details, source, position)
        self.function = function
        self.allowed = allowed

# E3004 - NotCallableError
class NotCallableError(RuntimeError):
    error_number = 4
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E3005 - ArgumentCountError
class ArgumentCountError(RuntimeError):
    error_number = 5
    def __init__(self, details: str, source: str, position: int, expected: int, received: int):
        super().__init__(details, source, position)
        self.expected = expected
        self.received = received

# E3006 - OverloadResolutionError
class OverloadResolutionError(RuntimeError):
    error_number = 6
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# Type Errors: E4000 – E4999
class TypeError(Error):
    exit_code = 4
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E4001 - ArgumentTypeError
class ArgumentTypeError(TypeError):
    error_number = 1
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

# E4002 - ArgumentValueError
class ArgumentValueError(TypeError):
    error_number = 2
    def __init__(self, details: str, source: str, position: int):
        super().__init__(details, source, position)

def error_formatter(error: Error, file_path: str = "<string>") -> str:
    source = error.source
    position = error.position

    # Calculate the error's line and column
    line = source.count("\n", 0, position) + 1
    line_start = source.rfind("\n", 0, position) + 1

    next_newline = source.find("\n", position)
    line_end = len(source) if next_newline == -1 else next_newline

    column = position - line_start + 1
    source_line = source[line_start:line_end]

    # construct the error-specific explanation
    match error:
        case UnexpectedCharacterError():
            description = f"Unexpected character '{error.details}'"
            hint = None

        case MissingNewlineError():
            description = "Expected a newline between statements"
            next_statement = source_line[column - 1:].strip()
            hint = f"Move `{next_statement}` to the next line."

        case UndefinedIdentifierError():
            description = f"Identifier '{error.details}' is not defined"
            hint = None

        case DivisionByZeroError():
            description = "Division by zero is not allowed"
            hint = None

        case ParameterError():
            description = f"Invalid parameter {error.details} encountered in function {error.function}"
            hint = error.allowed

        case MissingArgumentError():
            description = f"An input parameter is expected"
            hint = None

        case NotCallableError():
            description = f"function '{error.details}' is not callable"
            hint = None

        case ArgumentCountError():
            description = f"'{error.details}' expects {error.expected} {"argument" if error.expected == 1 else "arguments"}, but received {error.received}"
            hint = None

        case OverloadResolutionError():
            if error.details == "no_match":
                description = "No matching overload found for the provided arguments"
            elif error.details == "ambiguous":
                description = "Multiple overloads match the provided arguments"
            else:
                description = "Overload resolution failed"
            hint = None

        case ArgumentTypeError():
            description = error.details
            hint = None

        case ArgumentValueError():
            description = error.details
            hint = None

        case _:
            description = str(error.details)
            hint = None

    # Terminal colours
    red = "\033[31m"
    reset = "\033[0m"

    # Construct the traceback-style diagnostic
    exception_name = type(error).__name__
    diagnostic_code = f"E{error.exit_code}{error.error_number:03d}"

    location = f'  File "{reset}{file_path}{red}", line {line}, column {column}'

    lines = [
        location,
        f"    {source_line}",
        f"    {' ' * (column - 1)}^",
        f"[{diagnostic_code}] {exception_name}: {description}",
    ]

    if hint:
        lines.append(f"Hint: {hint}")

    diagnostic = "\n".join(lines)

    return f"{red}{diagnostic}{reset}"