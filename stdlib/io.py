import sys

def print(*values):
    sys.stdout.write(" ".join(str(value) for value in values))

def println(*values):
    sys.stdout.write(" ".join(str(value) for value in values) + "\n")

def input(mode="single", limit="all", output="string"):
    """
    Input(mode="single", limit="all", output="string")

    Read input from standard input (stdin)

    Parameters:
        mode:   "single" reads one line; "multiple" reads until limit or EOF
        limit:  "all" or a positive integer. Numeric limits require "multiple" mode, except when limit = 1
        output: "string" returns a string with newline characters when mode = multiple; "list" returns a list of strings in both modes

    Behavior:
        - newline terminators are removed; spaces and empty lines are preserved
        - multiple lines in text mode are joined with "\\n"
        - empty lines do not terminate reading; EOF does
        - invalid parameters raise ValueError, (ParameterError (E3003) pending implementation)
    """

    # validate input parameters
    if mode not in ("single", "multiple"):
        message = "Invalid reading mode detected, use mode = \"single\" to read single-line input and use mode = \"multiple\" for multi-line input"
        raise ValueError(message)

    if not (limit == "all" or (type(limit) is int and limit > 0)):
        message = "The limit specifies how many lines to read by a positive integer or use \"all\" to read all lines"
        raise ValueError(message)

    # validate combine input parameter groups
    if mode == "single" and limit not in ("all", 1):
        message = "Single mode only reads one line from the input, use mode = \"multiple\" to read more than one line"
        raise ValueError (message)

    if output not in ("string", "list"):
        message = "Use output = \"string\" to format it as a continuous string, or use output = \"list\" to output each line as an element in a list"
        raise ValueError(message)

    if mode == "single" and limit in ("all", 1):
        line = sys.stdin.readline().removesuffix("\n")
        if output == "string":
            return line
        if output == "list":
            return [line]

    if mode == "multiple":
        lines = []

        while limit == "all" or len(lines) < limit:
            line = sys.stdin.readline()

            if line == "":
                break

            lines.append(line.removesuffix("\n"))

        if output == "list":
            return lines

        return "\n".join(lines)