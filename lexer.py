from diagnostics.errors import UnexpectedCharacterError

# operator case table
OPERATORS = {
    "+": "ADD",
    "-": "SUBTRACT",
    "*": "MULTIPLY",
    "/": "DIVIDE",
    "=": "ASSIGN",
    "<": "LESS",
    ">": "GREATER"
}

# parenthesis case table
DELIMITERS = {
    "(": "LPAREN",
    ")": "RPAREN",
    "[": "LBRACKET",
    "]": "RBRACKET",
    "{": "LBRACE",
    "}": "RBRACE"
}

# operators with multiple characters
MULTICHAR_OPERATORS = {
    "==": "EQUAL",
    "!=": "NOT_EQUAL",
    "<=": "LESS_EQUAL",
    ">=": "GREATER_EQUAL",
}

BOOLEANS = {
    "true": "TRUE",
    "false": "FALSE"
}

KEYWORDS = {
    "if": "IF",
    "else": "ELSE",
    "while": "WHILE",
    "for": "FOR",
    "in": "IN",
    "lambda": "LAMBDA",
    "return": "RETURN"
}

def indentation(source: str, position: int) -> tuple[int, int]:
    column = 0
    source_length = len(source)

    while position < source_length:
        if source[position] == " ":
            column += 1
        elif source[position] == "\t":
            column = (column // 8 + 1) * 8
        elif source[position] == "\f":
            column = 0
        else:
            break
        position += 1
    return column, position

def tokenize(source: str) -> list[dict[str, str | int]]:
    # store completed tokens in the order they appear
    tokens = []

    # current position in the source code
    position = 0

    # continue until we reach the end of the source
    source_length = len(source)
    indent = [0]
    line_start = True
    delimiter_stack = []

    while position < source_length:
        if line_start:
            line_position = position
            current_indentation, position = indentation(source, position)
            if position >= source_length:
                break
            if source[position] != "\n":
                line_start = False

                if len(delimiter_stack) == 0:
                    if current_indentation > indent[-1]:
                        indent.append(current_indentation)
                        tokens.append({
                            "type": "INDENT",
                            "value": current_indentation,
                            "position": line_position
                        })
                    while current_indentation < indent[-1]:
                        indent.pop(-1)
                        tokens.append({
                            "type": "DEDENT",
                            "value": indent[-1],
                            "position": line_position
                        })

                    if not current_indentation == indent[-1]:
                        raise ValueError("The current indentation is not consistent")

        start = position
        char = source[position]

        # check for longest match
        if position + 2 <= source_length:
            if source[position:position + 2] == "//":
                while position < source_length and source[position] != "\n":
                    position += 1
                continue

            if source[position:position + 2] in MULTICHAR_OPERATORS:
                position += 2

                tokens.append({
                    "type": MULTICHAR_OPERATORS[source[start:position]],
                    "value": source[start:position],
                    "position": start
                })
                continue

        if char == "'" or char == "\"":
            content = ""
            opening = char
            position += 1
            terminated = False

            while position < source_length:
                if source[position] == opening:
                    tokens.append({
                        "type": "STRING",
                        "value": content,
                        "position": start
                    })
                    terminated = True
                    break

                # reject multi-line strings for now
                if not terminated and source[position] == "\n":
                    raise ValueError("Newline character detected in a string, not supported yet")

                content += source[position]
                position += 1

            # check for incompleted string
            if not terminated:
                raise ValueError("Not ending quotation symbol detected")

            # consume the ending quotation
            position += 1
            continue

        # identifiers: begin with a letter or underscore
        if char.isalpha() or char == "_":
            position += 1

            # continue through letters, digits, and underscores
            while position < source_length and (
                source[position].isalnum() or source[position] == "_"
            ):
                position += 1

            if source[start:position] in BOOLEANS:
                tokens.append({
                    "type": BOOLEANS[source[start:position]],
                    "value": source[start:position],
                    "position": start
                })
            elif source[start:position] in KEYWORDS:
                tokens.append({
                    "type": KEYWORDS[source[start:position]],
                    "value": source[start:position],
                    "position": start
                })
            else:
                tokens.append({
                    "type": "IDENTIFIER",
                    "value": source[start:position],
                    "position": start
                })
            continue

        # operators: +, -, *, /, =
        if char in OPERATORS:
            tokens.append({
                "type": OPERATORS[char],
                "value": char,
                "position": start
            })
            position += 1
            continue

        # integers: an integer consists of consecutive digits
        if char.isdigit():
            while position < source_length and source[position].isdigit():
                position += 1

            tokens.append({
                "type": "INTEGER",
                "value": source[start:position],
                "position": start
            })
            continue

        if char in DELIMITERS:
            if char in ("(", "[", "{"):
                delimiter_stack.append(char)
            else:
                if len(delimiter_stack) == 0 and char in (")", "]", "}"):
                    raise ValueError(f"Unexpected delimiter of {char} detected")
                else:
                    if delimiter_stack[-1] == "(" and char == ")" or delimiter_stack[-1] == "[" and char == "]" or delimiter_stack[-1] == "{" and char == "}":
                        delimiter_stack.pop(-1)
                    else:
                        raise ValueError(f"A mismatch in delimiters detected, the current pair is {delimiter_stack[-1]} and {char}")

            tokens.append({
                "type": DELIMITERS[char],
                "value": char,
                "position": start
            })
            position += 1
            continue

        if char == ",":
            tokens.append({
                "type": "COMMA",
                "value": char,
                "position": start
            })
            position += 1
            continue

        if char == ":":
            tokens.append({
                "type": "COLON",
                "value": ":",
                "position": start
            })
            position += 1
            continue

        # white spaces: advance cursor position by 1
        if char.isspace() and char != '\n':
            while position < source_length and source[position].isspace() and source[position] != '\n':
                position += 1
            continue

        if char == '\n':
            if len(delimiter_stack) == 0:
                tokens.append({
                    "type": "NEWLINE",
                    "value": "\n",
                    "position": start
                })
            line_start = True
            position += 1
            continue

        # skip unsupported characters
        raise UnexpectedCharacterError(char, source, position)

    if len(delimiter_stack) != 0:
        raise ValueError(f"Some leftover delimiter detected after reading the end of file: {delimiter_stack}")

    while len(indent) > 1:
        tokens.append({
            "type": "DEDENT",
            "value": indent[-1],
            "position": source_length
        })
        indent.pop(-1)
    return tokens