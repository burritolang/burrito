import math as _math
import builtins

def _validate_numbers(function_name, *values):
    """Validate that all arguments are finite integers or floats.

    Args:
        function_name: Name of the calling function, used in error messages.
        *values: Numeric arguments to validate.

    Raises:
        TypeError: If any argument is not an integer or float.
        ValueError: If any argument is NaN or infinite.

    Notes:
        Booleans are not accepted as numeric arguments.
    """

    if not all(type(value) in (int, float) for value in values):
        raise TypeError(
            f"{function_name}() expects integer or floating-point arguments"
        )

    if any(type(value) is float and not _math.isfinite(value) for value in values):
        raise ValueError(f"{function_name}() requires finite arguments")


def _validate_result(function_name, result):
    """Validate and return a numeric calculation result.

    Args:
        function_name: Name of the calling function, used in error messages.
        result: The calculated result to validate.

    Returns:
        The original result if validation succeeds.

    Raises:
        ValueError: If the result is a complex number.
        OverflowError: If the result is a non-finite float.
    """

    if type(result) is complex:
        raise ValueError(f"{function_name}() produced a complex result")

    if type(result) is float and not _math.isfinite(result):
        raise OverflowError(f"{function_name}() produced a non-finite result")

    return result


def abs(value):
    """Return the absolute value of a number.

    Args:
        value: An integer or float.

    Returns:
        The nonnegative magnitude of value, preserving its numeric type.

    Raises:
        TypeError: If value is not an integer or float.
        ValueError: If value is NaN or infinite.

    Examples:
        abs(-5)    # 5
        abs(3.5)   # 3.5
        abs(-2.5)  # 2.5
    """

    _validate_numbers("abs", value)

    result = -value if value < 0 else value
    return _validate_result("abs", result)


def power(base, exponent):
    """Raise a number to a specified exponent.

    Args:
        base: The integer or float base.
        exponent: The integer or float exponent.

    Returns:
        The result of base raised to exponent, as an integer or float.

    Raises:
        TypeError: If either argument is not an integer or float.
        ValueError: If an argument is NaN or infinite, zero is raised
            to a negative exponent, or the result is complex.
        OverflowError: If the calculation exceeds the supported
            numeric range or produces a non-finite result.

    Examples:
        power(2, 3)     # 8
        power(4, 0.5)   # 2.0
        power(2, -2)    # 0.25
        power(0, 0)     # 1

    Notes:
        Complex results are not supported.
        Zero raised to the zeroth power returns 1.
    """

    _validate_numbers("power", base, exponent)

    if base == 0 and exponent < 0:
        raise ValueError("power() cannot raise zero to a negative exponent")

    try:
        result = base ** exponent
    except OverflowError as error:
        raise OverflowError(
            "power() result exceeds the supported numeric range"
        ) from error

    return _validate_result("power", result)


def min(*values):
    """Return the smallest value from numeric arguments or one collection.

    Args:
        *values: One or more integers or floats, or a single nonempty
            list, tuple, or set containing integers and/or floats.

    Returns:
        The smallest numeric value, preserving the type of the selected value.

    Raises:
        TypeError: If an argument or collection element is not an integer
            or float (including booleans), or if a collection is combined
            with additional arguments.
        ValueError: If no arguments are provided, the collection is empty,
            or any numeric value is NaN or infinite.

    Examples:
        min(3, 1, 5)       # 1
        min([3, 1, 5])     # 1
        min((3, 1, 5))     # 1
        min({3, 1, 5})     # 1
        min(-2, -5, -1)    # -5
        min(2.5, 3, 1.5)   # 1.5

    Notes:
        A single collection is unpacked conceptually before comparison.
        Nested collections and dictionaries are not supported.
    """

    if not values:
        raise ValueError("min() requires at least one argument")

    if len(values) == 1 and isinstance(values[0], (list, tuple, set)):
        if len(values[0]) == 0:
            raise ValueError("min() requires a non-empty collection")
        values = values[0]

    _validate_numbers("min", *values)

    if isinstance(values, set):
        normalized = []
        for value in values:
            normalized.append(value)
        values = normalized

    smallest = values[0]
    for value in values[1:]:
        if value < smallest:
            smallest = value

    return _validate_result("min", smallest)


def max(*values):
    """Return the largest value from numeric arguments or one collection.

    Args:
        *values: One or more integers or floats, or a single nonempty
            list, tuple, or set containing integers and/or floats.

    Returns:
        The largest numeric value, preserving the type of the selected value.

    Raises:
        TypeError: If an argument or collection element is not an integer
            or float (including booleans), or if a collection is combined
            with additional arguments.
        ValueError: If no arguments are provided, the collection is empty,
            or any numeric value is NaN or infinite.

    Examples:
        max(3, 1, 5)       # 5
        max([3, 1, 5])     # 5
        max((3, 1, 5))     # 5
        max({3, 1, 5})     # 5
        max(-2, -5, -1)    # -1
        max(2.5, 3, 1.5)   # 3

    Notes:
        A single collection is unpacked conceptually before comparison.
        Nested collections and dictionaries are not supported.
    """

    if not values:
        raise ValueError("max() requires at least one argument")

    if len(values) == 1 and isinstance(values[0], (list, tuple, set)):
        if len(values[0]) == 0:
            raise ValueError("max() requires a non-empty collection")
        values = values[0]

    _validate_numbers("max", *values)

    if isinstance(values, set):
        normalized = []
        for value in values:
            normalized.append(value)
        values = normalized

    largest = values[0]
    for value in values[1:]:
        if value > largest:
            largest = value

    return _validate_result("max", largest)


def clamp(value, min, max):
    """Constrain a number to an inclusive minimum-maximum range.

    Args:
        value: The integer or float to constrain.
        min: The inclusive lower bound.
        max: The inclusive upper bound.

    Returns:
        The lower bound if value is below min.
        The upper bound if value is above max.
        Otherwise, the original value.

    Raises:
        TypeError: If any argument is not an integer or float.
        ValueError: If any argument is NaN or infinite, or if
            min is greater than max.

    Examples:
        clamp(5, 0, 10)    # 5
        clamp(-5, 0, 10)   # 0
        clamp(15, 0, 10)   # 10
        clamp(5, 5, 5)     # 5

    Notes:
        Both boundaries are inclusive.
        The minimum and maximum may be equal.
    """

    _validate_numbers("clamp", value, min, max)

    if min > max:
        raise ValueError(
            "clamp() requires minimum to be less than or equal to maximum"
        )

    if value < min:
        result = min
    elif value > max:
        result = max
    else:
        result = value

    return _validate_result("clamp", result)


def root(value, degree=2):
    """Calculate the real nth root of a number.

    Args:
        value: The integer or float whose root is calculated.
        degree: The root degree, defaulting to 2 (square root).

    Returns:
        The calculated real root as a float.

    Raises:
        TypeError: If value or degree is not an integer or float.
        ValueError: If an argument is NaN or infinite, degree is zero,
            zero has a negative degree, or a negative value is
            combined with a degree that is not an odd integer.
        OverflowError: If the result exceeds the supported numeric range
            or cannot be represented as a finite float.

    Examples:
        root(16)       # 4.0
        root(27, 3)    # 3.0 (approximately)
        root(-8, 3)    # -2.0
        root(16, -2)   # 0.25
        root(0)        # 0.0

    Notes:
        Negative values require odd integer degrees.
        Fractional degrees are supported for positive values.
        Results are subject to floating-point precision limitations.
    """

    _validate_numbers("root", value, degree)

    if degree == 0:
        raise ValueError("root() requires a nonzero degree")

    if value == 0:
        if degree < 0:
            raise ValueError(
                "root() requires a positive degree when value is zero"
            )

        return _validate_result("root", 0.0)

    if value < 0:
        if type(degree) is float and not degree.is_integer():
            raise ValueError(
                "root() requires an odd integer degree for negative values"
            )

        if degree % 2 == 0:
            raise ValueError(
                "root() requires an odd integer degree for negative values"
            )

    try:
        exponent = 1 / degree

        if value < 0:
            result = -(abs(value) ** exponent)
        else:
            result = value ** exponent

        result = float(result)

    except OverflowError as error:
        raise OverflowError(
            "root() result exceeds the supported numeric range"
        ) from error

    return _validate_result("root", result)

def round(value, digit=0):
    """Round a number to the specified decimal position.

    Args:
        value: A finite integer or float to round.
        digit: Decimal position to round to, defaulting to 0.
            Positive values round after the decimal point; negative
            values round to tens, hundreds, and larger positions.

    Returns:
        An integer when digit is zero or negative, or a float when
        digit is positive. Halfway values are rounded away from zero.

    Raises:
        TypeError: If value is not an integer or float, or digit
            is not an integer.
        ValueError: If value is NaN or infinite.
        OverflowError: If the floating-point result is not finite.

    Examples:
        round(3.7)         # 4
        round(2.5)         # 3
        round(-2.5)        # -3
        round(3.14159, 2)  # 3.14
        round(125, -1)     # 130
        round(125, 3)      # 125.0

    Notes:
        Trailing decimal zeros are not preserved in float results.
        Float rounding reflects the binary floating-point value,
        which may differ slightly from the decimal value typed.
    """

    _validate_numbers("round", value)

    if type(digit) is not int:
        raise TypeError("round() requires digit to be an integer")

    # case 1: integer input with nonnegative decimal positions
    if type(value) is int and digit >= 0:
        return value if digit == 0 else float(value)

    # case 2: integer input with negative decimal positions
    if type(value) is int:
        factor = 10 ** (-digit)
        magnitude = abs(value)

        quotient, remainder = divmod(magnitude, factor)

        if remainder * 2 >= factor:
            quotient += 1

        rounded = quotient * factor
        return -rounded if value < 0 else rounded

    # case 3: floating-point input
    from decimal import Decimal, ROUND_HALF_UP, localcontext
    import builtins as _builtins

    decimal_value = Decimal.from_float(value)

    with localcontext() as context:
        context.prec = int(_builtins.max(
            28,
            len(decimal_value.as_tuple().digits) + abs(digit) + 2
        ))

        context.Emax = int(_builtins.max(
            context.Emax,
            abs(digit) + 100
        ))

        context.Emin = int(_builtins.min(
            context.Emin,
            -abs(digit) - 100
        ))

        quantum = Decimal(1).scaleb(-digit)

        rounded = decimal_value.quantize(
            quantum,
            rounding=ROUND_HALF_UP
        )

    if digit <= 0:
        return int(rounded)

    return _validate_result("round", float(rounded))

def floor(value):
    """Return the greatest integer less than or equal to a number.

    Args:
        value: A finite integer or float.

    Returns:
        The mathematical floor of value as an integer.

    Raises:
        TypeError: If value is not an integer or float.
        ValueError: If value is NaN or infinite.

    Examples:
        floor(3.7)   # 3
        floor(-3.7)  # -4
        floor(-3.0)  # -3

    Notes:
        Flooring rounds toward negative infinity, not toward zero.
        Large integer inputs retain their exact value.
    """

    _validate_numbers("floor", value)
    integer = int(value)

    if value < integer:
        return integer - 1

    return integer

def ceiling(value):
    """Return the smallest integer greater than or equal to a number.

    Args:
        value: A finite integer or float.

    Returns:
        The mathematical ceiling of value as an integer.

    Raises:
        TypeError: If value is not an integer or float.
        ValueError: If value is NaN or infinite.

    Examples:
        ceiling(3.2)   # 4
        ceiling(-3.2)  # -3
        ceiling(3.0)   # 3

    Notes:
        Ceiling rounds toward positive infinity, not away from zero.
        Large integer inputs retain their exact value.
    """

    _validate_numbers("ceiling", value)
    integer = int(value)

    if value > integer:
        return integer + 1

    return integer

def truncate(value, digit=0):
    """Discard digits beyond a specified decimal position toward zero.

    Args:
        value: A finite integer or float to truncate.
        digit: Decimal position to retain, defaulting to 0.
            Positive values retain decimal places; negative values
            discard ones, tens, or other lower positions.

    Returns:
        An integer when digit is zero or negative, or a float when
        digit is positive. Discarded digits never cause rounding.

    Raises:
        TypeError: If value is not an integer or float, or digit
            is not an integer.
        ValueError: If value is NaN or infinite.
        OverflowError: If a floating-point result cannot be finite.

    Examples:
        truncate(3.1415926)      # 3
        truncate(3.1415926, 3)   # 3.141
        truncate(-3.1415926, 3)  # -3.141
        truncate(125, -1)       # 120
        truncate(-125, -1)      # -120
        truncate(125, 3)        # 125.0

    Notes:
        Truncation moves toward zero, unlike floor() and ceiling().
        Float inputs are interpreted using their shortest decimal
        string representation before truncation. Trailing zeros
        are not preserved in float results.
    """

    _validate_numbers("truncate", value)

    if type(digit) is not int:
        raise TypeError("truncate() requires digit to be an integer")

    # case 1: no decimal places
    if digit == 0:
        return int(value)

    # case 2: integer input
    if type(value) is int:
        if digit > 0:
            return _validate_result("truncate", float(value))

        factor = 10 ** (-digit)
        magnitude = abs(value)

        truncated = (magnitude // factor) * factor
        return -truncated if value < 0 else truncated

    # case 3: floating-point input
    from decimal import Decimal, ROUND_DOWN, localcontext
    import builtins as _builtins

    decimal_value = Decimal(str(value))

    with localcontext() as context:
        context.prec = int(_builtins.max(
            28,
            len(decimal_value.as_tuple().digits) + abs(digit) + 2
        ))

        quantum = Decimal(1).scaleb(-digit)
        truncated = decimal_value.quantize(
            quantum,
            rounding=ROUND_DOWN
        )

    if digit < 0:
        return int(truncated)

    return _validate_result("truncate", float(truncated))

def sign(value):
    """Return the sign of a finite number.

    Args:
        value: A finite integer or float.

    Returns:
        -1 for negative values, 0 for zero, or 1 for positive values.

    Raises:
        TypeError: If value is not an integer or float.
        ValueError: If value is NaN or infinite.

    Examples:
        sign(-5)    # -1
        sign(0)     # 0
        sign(3.14)  # 1
    """

    _validate_numbers("sign", value)

    if value < 0:
        return -1
    elif value > 0:
        return 1
    else:
        return 0

def mod(value, divisor, output = "remainder"):
    """Calculate the floor-division quotient, remainder, or both.

    Args:
        value: A finite integer or float dividend.
        divisor: A finite nonzero integer or float divisor.
        output: Result to return: "remainder" (default), "quotient",
            or "all" for a (quotient, remainder) tuple.

    Returns:
        The selected quotient or remainder, or a tuple containing both.

    Raises:
        TypeError: If value or divisor is not an integer or float.
        ValueError: If an argument is NaN or infinite, divisor is zero,
            or output is not a supported mode.

    Examples:
        mod(17, 5)              # 2
        mod(17, 5, "quotient")  # 3
        mod(17, 5, "all")       # (3, 2)
        mod(-17, 5, "all")      # (-4, 3)

    Notes:
        Quotients use floor division; remainders follow the divisor's
        sign for nonzero results. Floating-point results may be inexact.
    """

    _validate_numbers("mod", value, divisor)
    if divisor == 0:
        raise ValueError("The divisor needs to be a non-zero number")

    remainder = value % divisor
    quotient = value // divisor

    if output not in ("remainder", "quotient", "all"):
        raise ValueError("Use the output parameter to choose the output value type (remainder, quotient, and all)")

    if output == "remainder":
        return remainder
    elif output == "quotient":
        return quotient
    else:
        return quotient, remainder

def gcd(a, b):
    """Return the nonnegative greatest common divisor of two integers.

    Args:
        a: First integer.
        b: Second integer.

    Returns:
        The greatest common divisor, with gcd(0, 0) defined as 0.

    Raises:
        TypeError: If either argument is not an integer.

    Examples:
        gcd(48, 18)    # 6
        gcd(-48, -18)  # 6
        gcd(0, 18)     # 18
        gcd(0, 0)      # 0

    Notes:
        Uses the Euclidean algorithm. Negative inputs are supported.
    """

    _validate_numbers("gcd", a, b)
    if type(a) is not int or type(b) is not int:
        raise TypeError("gcd() requires both input values to be integer")

    if a == 1 or b == 1 or a == -1 or b == -1:
        return 1
    if a == 0:
        return abs(b)
    if b == 0:
        return abs(a)

    values = [a, b]
    while values[1] != 0:
        a = values[0]
        b = values[1]
        values = [b, a % b]

    return abs(values[0])

def lcm(a, b):
    """Return the nonnegative least common multiple of two integers.

    Args:
        a: First integer.
        b: Second integer.

    Returns:
        The least common multiple, or 0 if either argument is zero.

    Raises:
        TypeError: If either argument is not an integer.

    Examples:
        lcm(12, 18)   # 36
        lcm(-12, 18)  # 36
        lcm(0, 18)    # 0
        lcm(0, 0)     # 0

    Notes:
        Uses gcd() and exact integer arithmetic to avoid precision loss.
    """

    _validate_numbers("lcm", a, b)
    if type(a) is not int or type(b) is not int:
        raise TypeError("lcm() requires both input values to be integer")

    if a == 0 or b == 0:
        return 0

    result = (abs(a * b)) // gcd(a, b)
    return int(result)

def factorial(value):
    """Return the factorial of a nonnegative integer.

    Args:
        value: A nonnegative integer.

    Returns:
        The product of integers from 1 through value; 0! is 1.

    Raises:
        TypeError: If value is not an integer.
        ValueError: If value is negative.

    Examples:
        factorial(0)   # 1
        factorial(1)   # 1
        factorial(5)   # 120
        factorial(10)  # 3628800

    Notes:
        Uses iterative multiplication and arbitrary-precision integers.
    """

    _validate_numbers("factorial", value)
    if type(value) is not int:
        raise TypeError("factorial() requires an integer value input")

    if value < 0:
        raise ValueError("factorial() requires the input value to not be negative")

    if value == 0 or value == 1:
        return 1

    result = 1
    while value != 0:
        result *= value
        value -= 1

    return result

def sum(*numbers):
    if len(numbers) == 0:
        raise ValueError("sum() requires at least one argument to process")
    if len(numbers) == 1 and isinstance(numbers[0], (list, tuple, set)):
        if len(numbers[0]) == 0:
            raise ValueError("sum() requires a non-empty collection")
        numbers = numbers[0]
    if len(numbers) > 1 and any(isinstance(value, (list, tuple, set, dict)) for value in numbers):
        raise TypeError("sum() accepts either individual numbers or a single collection of numbers")
    _validate_numbers("sum", *numbers)

    result = builtins.sum(numbers)
    return _validate_result("sum", result)