from diagnostics.errors import MissingNewlineError, MissingArgumentError

COMPARISON_OPERATORS = {
    "EQUAL",
    "NOT_EQUAL",
    "LESS",
    "LESS_EQUAL",
    "GREATER",
    "GREATER_EQUAL"
}


def parse(tokens: list[dict[str, str | int]], source: str):
    position = 0
    length = len(tokens)

    # Level 1: Atomic expressions
    def parse_primary():
        nonlocal position

        if position >= length:
            raise ValueError("Expected an operand, but reached the end of input")

        token = tokens[position]
        kind = token["type"]

        if kind == "IDENTIFIER":
            position += 1
            return ("IDENTIFIER", token["value"], token["position"])

        if kind in ("TRUE", "FALSE"):
            position += 1
            return ("BOOLEAN", kind == "TRUE", token["position"])

        if kind == "STRING":
            position += 1
            return ("STRING", token["value"], token["position"])

        if kind == "INTEGER":
            position += 1
            return ("INTEGER", int(token["value"]), token["position"])

        if kind == "LBRACKET":
            return parse_list()

        if kind == "LPAREN":
            position += 1
            inner = parse_expression()

            if position >= length or tokens[position]["type"] != "RPAREN":
                raise ValueError("The parenthesis pair is invalid")

            position += 1
            return inner

        raise ValueError(f"Expected an operand, got {kind}")

    # Level 2: Postfix operations
    def parse_postfix():
        nonlocal position

        expression = parse_primary()

        while position < length and tokens[position]["type"] == "LPAREN":
            position += 1
            arguments = []

            while position < length and tokens[position]["type"] != "RPAREN":
                arguments.append(parse_expression())

                if position < length and tokens[position]["type"] == "COMMA":
                    comma = tokens[position]
                    position += 1

                    if position >= length or tokens[position]["type"] == "RPAREN":
                        name = (
                            expression[1]
                            if expression[0] == "IDENTIFIER"
                            else "<expression>"
                        )

                        raise MissingArgumentError(
                            ",",
                            source,
                            str(name),
                            int(comma["position"])
                        )

                elif position < length and tokens[position]["type"] == "RPAREN":
                    break

                else:
                    name = (
                        expression[1]
                        if expression[0] == "IDENTIFIER"
                        else "<expression>"
                    )

                    error_position = int(tokens[position - 1]["position"])

                    raise MissingArgumentError(
                        ",",
                        source,
                        str(name),
                        error_position
                    )

            if position >= length or tokens[position]["type"] != "RPAREN":
                raise ValueError("Expected ')' to close function call")

            position += 1
            expression = ("CALL", expression, arguments)

        return expression

    # Level 3: Unary expressions
    def parse_unary():
        return parse_postfix()

    # Level 4: Multiplication and division
    def parse_term():
        nonlocal position

        left = parse_unary()

        while position < length and tokens[position]["type"] in (
            "MULTIPLY",
            "DIVIDE"
        ):
            operator = tokens[position]["type"]
            character_offset = tokens[position]["position"]
            position += 1

            right = parse_unary()
            left = (operator, left, right, character_offset)

        return left

    # Level 5: Addition and subtraction
    def parse_arithmetic():
        nonlocal position

        left = parse_term()

        while position < length and tokens[position]["type"] in (
            "ADD",
            "SUBTRACT"
        ):
            operator = tokens[position]["type"]
            character_offset = tokens[position]["position"]
            position += 1

            right = parse_term()
            left = (operator, left, right, character_offset)

        return left

    # List expressions
    def parse_list():
        nonlocal position

        start = tokens[position]["position"]
        position += 1
        elements = []

        if position < length and tokens[position]["type"] == "RBRACKET":
            position += 1
            return ("LIST", elements, start)

        while position < length:
            elements.append(parse_expression())

            if position < length and tokens[position]["type"] == "COMMA":
                position += 1

                if position < length and tokens[position]["type"] == "RBRACKET":
                    position += 1
                    return ("LIST", elements, start)

                continue

            elif position < length and tokens[position]["type"] == "RBRACKET":
                position += 1
                return ("LIST", elements, start)

            else:
                raise ValueError("Unknown characters detected")

        raise ValueError("Expected ']' to close list")

    # Comparison expressions
    def parse_comparison():
        nonlocal position

        left = parse_arithmetic()

        if (
            position < length
            and tokens[position]["type"] in COMPARISON_OPERATORS
        ):
            operator = tokens[position]["type"]
            character_offset = tokens[position]["position"]
            position += 1

            right = parse_arithmetic()
            left = (operator, left, right, character_offset)

        return left

    # Expression entry point
    def parse_expression():
        return parse_comparison()

    # Statements
    def parse_statement():
        nonlocal position

        if tokens[position]["type"] == "IF":
            return parse_if()

        if tokens[position]["type"] == "FOR":
            return parse_for()

        assign_token_position = position + 1

        if (
            position + 1 < length
            and tokens[position]["type"] == "IDENTIFIER"
            and tokens[position + 1]["type"] == "ASSIGN"
        ):
            name = tokens[position]["value"]
            position += 2

            value = parse_expression()

            return (
                tokens[assign_token_position]["type"],
                name,
                value,
                tokens[assign_token_position]["position"]
            )

        return parse_expression()

    # Statement sequences
    def parse_statements(dedent_stop: bool = False):
        nonlocal position

        if length == 0:
            raise ValueError("Expected an expression, but input is empty")

        tree = []

        while position < length:
            if tokens[position]["type"] == "NEWLINE":
                position += 1

            elif tokens[position]["type"] == "DEDENT":
                if dedent_stop:
                    position += 1
                    return tree

                raise ValueError("An unexpected dedent token detected")

            else:
                from_block_statement = tokens[position]["type"] in (
                    "IF",
                    "FOR"
                )

                tree.append(parse_statement())

                if (
                    not from_block_statement
                    and position < length
                    and tokens[position]["type"] not in ("NEWLINE", "DEDENT")
                ):
                    raise MissingNewlineError(
                        str(tokens[position]["type"]),
                        source,
                        int(tokens[position]["position"])
                    )

        return tree

    # Indentation-sensitive blocks
    def parse_block():
        nonlocal position

        if position >= length or tokens[position]["type"] != "INDENT":
            raise ValueError("An indentation token expected")

        position += 1
        return parse_statements(True)

    # If / else statements
    def parse_if():
        nonlocal position

        start = tokens[position]["position"]
        position += 1

        result = parse_expression()

        if position >= length or tokens[position]["type"] != "COLON":
            raise ValueError("Expected ':' after if condition")

        position += 1

        if position >= length or tokens[position]["type"] != "NEWLINE":
            raise ValueError("Expected a new line after if condition")

        position += 1

        if_body = parse_block()
        else_body = []

        if position < length and tokens[position]["type"] == "ELSE":
            position += 1

            if position >= length or tokens[position]["type"] != "COLON":
                raise ValueError("Expected ':' after else")

            position += 1

            if position >= length or tokens[position]["type"] != "NEWLINE":
                raise ValueError("Expected a new line after else")

            position += 1

            else_body = parse_block()

        return ("IF", result, if_body, else_body, start)

    # For statements
    def parse_for():
        nonlocal position

        start = tokens[position]["position"]
        position += 1

        if position >= length or tokens[position]["type"] != "IDENTIFIER":
            raise ValueError("An identifier expected after a for token")

        target = tokens[position]["value"]
        position += 1

        if position >= length:
            raise ValueError("The parser reaches the end of file before complete")

        if tokens[position]["type"] != "IN":
            raise ValueError("Expected an in after a for keyword")

        position += 1

        iterable = parse_expression()

        if position >= length or tokens[position]["type"] != "COLON":
            raise ValueError("Expected ':' after for condition")

        position += 1

        if position >= length or tokens[position]["type"] != "NEWLINE":
            raise ValueError("Expected a new line to start the body")

        position += 1

        body = parse_block()

        return ("FOR", target, iterable, body, start)

    return parse_statements()