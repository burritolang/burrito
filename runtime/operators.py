from runtime.quantified import QuantifiedValue

def compare(left, operator, right):
    if type(operator) is not str:
        raise TypeError("compare() requires a valid string operator to compare")
    if operator not in ("==", "<", "<=", ">", ">=", "!="):
        raise ValueError("compare() only accepts valid comparison operator, please \"==\", \"<\", \"<=\", \">\", \">=\", \"!=\"")
    if isinstance(left, QuantifiedValue) or isinstance(right, QuantifiedValue):
        return compare_quantified(left, operator, right)
    if operator in ("<", "<=", ">", ">="):
        if type(left) not in (int, float) or type(right) not in (int, float):
            raise TypeError("Ordering comparisons require numeric operands")

    match operator:
        case "==":
            return equal(left, right)
        case "<":
            return left < right
        case "<=":
            return left <= right
        case ">":
            return left > right
        case ">=":
            return left >= right
        case "!=":
            return not equal(left, right)

def equal(left, right):
    if type(left) in (int, float) and type(right) in (int, float):
        return left == right
    else:
        # early returns - type mismatch, None
        if type(left) is not type(right):
            return False
        if left is None or right is None:
            return left is None and right is None

        # lists
        if isinstance(left, (list, tuple)) and isinstance(right, (list, tuple)):
            # early return - length mismatch
            if len(left) != len(right):
                return False

            list_length = len(left)
            for index in range(list_length):
                if not equal(left[index], right[index]):
                    return False

            return True

        # sets
        if isinstance(left, set) and isinstance(right, set):
            # early return - length mismatch
            if len(left) != len(right):
                return False

            unseen = list(right)
            for left_value in left:
                found = False
                for index, right_value in enumerate(unseen):
                    if equal(left_value, right_value):
                        found = True
                        unseen.pop(index)
                        break
                if not found:
                    return False

            return True

        # dictionaries
        if isinstance(left, dict) and isinstance(right, dict):
            # early return - length mismatch
            if len(left) != len(right):
                return False

            unseen = list(right.items())
            for left_key, left_value in left.items():
                found = False
                for index, (right_key, right_value) in enumerate(unseen):
                    if equal(left_key, right_key):
                        if equal(left_value, right_value):
                            found = True
                            unseen.pop(index)
                            break

                if not found:
                    return False

            return True

    return left == right

def compare_quantified(left, operator, right):
    if not isinstance(left, QuantifiedValue) and not isinstance(right, QuantifiedValue):
        raise TypeError("compare_quantified() requires quantified values as input")
    if type(operator) is not str:
        raise TypeError("compare() requires a valid string operator to compare")
    if operator not in ("==", "<", "<=", ">", ">=", "!="):
        raise ValueError("compare() only accepts valid comparison operator, please \"==\", \"<\", \"<=\", \">\", \">=\", \"!=\"")
    if operator in ("<", "<=", ">", ">="):
        if type(left) not in (QuantifiedValue, int, float) or type(right) not in (QuantifiedValue, int, float):
            raise TypeError("Ordering comparisons require numeric operands or quantified values")

        if isinstance(left, QuantifiedValue):
            for value in left.values:
                if type(value) not in (int, float):
                    raise TypeError("Ordering comparisons require all quantified values to be numeric")

        if isinstance(right, QuantifiedValue):
            for value in right.values:
                if type(value) not in (int, float):
                    raise TypeError("Ordering comparisons require all quantified values to be numeric")

    if isinstance(left, QuantifiedValue) and not isinstance(right, QuantifiedValue):
        return quantify_results(
            left.mode,
            (compare(value, operator, right) for value in left.values)
        )
    elif not isinstance(left, QuantifiedValue) and isinstance(right, QuantifiedValue):
        return quantify_results(
            right.mode,
            (compare(left, operator, value) for value in right.values)
        )
    else:
        return quantify_results(
            left.mode,
            (
                quantify_results(
                    right.mode,
                    (compare(left_value, operator, right_value) for right_value in right.values)
                )
                for left_value in left.values
            )
        )

def quantify_results(mode, results):
    # reduce comparison results using a quantifier, with short-circuiting
    if mode not in ("all", "any", "either"):
        raise ValueError("Unknown quantifier mode")

    matches = 0
    for result in results:
        if mode == "all" and not result:
            return False
        if mode == "any" and result:
            return True
        if mode == "either" and result:
            matches += 1
            if matches > 1:
                return False

    if mode == "all":
        return True
    if mode == "any":
        return False
    return matches == 1