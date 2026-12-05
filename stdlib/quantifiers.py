from runtime.quantified import QuantifiedValue

def all(*args):
    normalized_value = []
    if len(args) == 1:
        if isinstance(args[0], (list, tuple, set)):
            for value in args[0]:
                normalized_value.append(value)
        elif isinstance(args[0], (int, float)):
            normalized_value = [args[0]]
        else:
            raise TypeError("all() expects a number or a list, tuple, or set; dictionaries are not supported")
    else:
        for value in args:
            if isinstance(value, dict):
                raise TypeError("all() doesn't accept dictionaries")

        normalized_value = list(args)
    return QuantifiedValue("all", normalized_value)

def any(*args):
    normalized_value = []
    if len(args) == 1:
        if isinstance(args[0], (list, tuple, set)):
            for value in args[0]:
                normalized_value.append(value)
        elif isinstance(args[0], (int, float)):
            normalized_value = [args[0]]
        else:
            raise TypeError("any() expects a number or a list, tuple, or set; dictionaries are not supported")
    else:
        for value in args:
            if isinstance(value, dict):
                raise TypeError("any() doesn't accept dictionaries")

        normalized_value = list(args)
    return QuantifiedValue("any", normalized_value)
